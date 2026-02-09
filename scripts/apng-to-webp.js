const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

// Configuration
const CONFIG = {
  DOWNLOADS_DIR: '../downloads',
  RESOLUTIONS: [80, 88, 96, 108, 112, 120, 128, 136, 144, 256],
  CONCURRENT_CONVERSIONS: 3,
  WEBP_QUALITY: 60,
  COMPRESSION_LEVEL: 5
};

class AnimatedConverter {
  constructor() {
    this.processedCount = 0;
    this.errorCount = 0;
    this.totalImages = 0;
    this.errors = [];
    this.stats = {
      apngGenerated: 0,
      webpGenerated: 0,
      apngFailed: 0,
      webpFailed: 0
    };
  }

  // Find all Animated.png files recursively
  findAnimatedImages(dir, fileList = []) {
    const items = fs.readdirSync(dir);

    for (const item of items) {
      const fullPath = path.join(dir, item);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        this.findAnimatedImages(fullPath, fileList);
      } else if (item === 'Animated.png') {
        fileList.push(fullPath);
      }
    }

    return fileList;
  }

  ensureDir(dirPath) {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  }

  // Phase 1: Generate resized APNG
  async generateResizedApng(inputFile, outputFile, size) {
    return new Promise((resolve, reject) => {
      const args = [
        '-i', inputFile,
        '-vf', `scale=${size}:${size}:flags=lanczos:force_original_aspect_ratio=decrease,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
        '-plays', '0',
        '-f', 'apng',
        '-y',
        outputFile
      ];

      const ffmpeg = spawn('ffmpeg', args);
      
      let stderr = '';

      ffmpeg.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      ffmpeg.on('close', (code) => {
        if (code === 0) {
          // Verify file was created
          if (fs.existsSync(outputFile)) {
            const stats = fs.statSync(outputFile);
            if (stats.size > 0) {
              resolve({ outputFile, size: stats.size });
            } else {
              reject(new Error(`Output file created but is empty (0 bytes)`));
            }
          } else {
            reject(new Error(`ffmpeg succeeded but output file was not created`));
          }
        } else {
          reject(new Error(`ffmpeg exited with code ${code}`));
        }
      });

      ffmpeg.on('error', (err) => {
        reject(new Error(`Failed to start ffmpeg: ${err.message}`));
      });

      ffmpeg.stdin.end();
    });
  }

  // Phase 2: Convert APNG to WebP
  async apngToWebp(inputFile, outputFile) {
    return new Promise((resolve, reject) => {
      const ffmpeg = spawn('ffmpeg', [
        '-i',
        inputFile,
        '-lossless',
        '0',
        '-compression_level',
        String(CONFIG.COMPRESSION_LEVEL),
        '-quality',
        String(CONFIG.WEBP_QUALITY),
        '-loop',
        '0',
        '-y',
        outputFile,
      ]);

      let stderr = '';

      ffmpeg.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      ffmpeg.on('close', (code) => {
        if (code === 0) {
          // Verify file was created
          if (fs.existsSync(outputFile)) {
            const stats = fs.statSync(outputFile);
            if (stats.size > 0) {
              resolve({ outputFile, size: stats.size });
            } else {
              reject(new Error(`Output file created but is empty (0 bytes)`));
            }
          } else {
            reject(new Error(`ffmpeg succeeded but output file was not created`));
          }
        } else {
          reject(new Error(`ffmpeg exited with code ${code}\n${stderr.substring(0, 300)}`));
        }
      });

      ffmpeg.on('error', (err) => {
        reject(new Error(`Failed to start ffmpeg: ${err.message}`));
      });

      ffmpeg.stdin.end();
    });
  }

  // Process single image: Phase 1 (APNG) then Phase 2 (WebP)
  async convertImage(imagePath) {
    const dir = path.dirname(imagePath);
    const relativePath = path.relative(CONFIG.DOWNLOADS_DIR, imagePath);

    console.log(`\n${'='.repeat(60)}`);
    console.log(`Processing: ${relativePath}`);
    console.log('='.repeat(60));

    const apngResults = [];
    const webpResults = [];

    // PHASE 1: Generate resized APNGs
    console.log('\n📦 Phase 1: Generating resized APNGs...');
    for (const size of CONFIG.RESOLUTIONS) {
      const apngPath = path.join(dir, `Animated_${size}.png`);
      
      try {
        const result = await this.generateResizedApng(imagePath, apngPath, size);
        const fileSizeKB = (result.size / 1024).toFixed(2);
        console.log(`  ✓ ${size}x${size} APNG (${fileSizeKB} KB)`);
        apngResults.push({ success: true, size, path: apngPath, fileSize: result.size });
        this.stats.apngGenerated++;
      } catch (error) {
        console.error(`  ✗ ${size}x${size} APNG: ${error.message}`);
        apngResults.push({ success: false, size, error: error.message });
        this.stats.apngFailed++;
      }
    }

    // PHASE 2: Convert APNGs to WebP
    console.log('\n🎨 Phase 2: Converting APNGs to WebP...');
    for (const apngResult of apngResults) {
      if (!apngResult.success) {
        console.log(`  ⊘ ${apngResult.size}x${apngResult.size} WebP (skipped - no APNG)`);
        webpResults.push({ success: false, size: apngResult.size, error: 'APNG generation failed' });
        this.stats.webpFailed++;
        continue;
      }

      const webpPath = path.join(dir, `Animated_${apngResult.size}.webp`);
      
      try {
        const result = await this.apngToWebp(apngResult.path, webpPath);
        const fileSizeKB = (result.size / 1024).toFixed(2);
        console.log(`  ✓ ${apngResult.size}x${apngResult.size} WebP (${fileSizeKB} KB)`);
        webpResults.push({ success: true, size: apngResult.size, fileSize: result.size });
        this.stats.webpGenerated++;

        // Optional: Delete intermediate APNG to save space
        // fs.unlinkSync(apngResult.path);
      } catch (error) {
        console.error(`  ✗ ${apngResult.size}x${apngResult.size} WebP: ${error.message}`);
        webpResults.push({ success: false, size: apngResult.size, error: error.message });
        this.stats.webpFailed++;
      }
    }

    // Track errors
    const failures = webpResults.filter(r => !r.success);
    if (failures.length > 0) {
      this.errors.push({
        image: imagePath,
        failures: failures
      });
      if (failures.length === CONFIG.RESOLUTIONS.length) {
        this.errorCount++;
      }
    }
    
    if (failures.length < CONFIG.RESOLUTIONS.length) {
      this.processedCount++;
    }
  }

  // Check if ffmpeg is available
  async checkFFmpeg() {
    return new Promise((resolve) => {
      const ffmpeg = spawn('ffmpeg', ['-version']);
      
      let output = '';
      ffmpeg.stdout.on('data', (data) => {
        output += data.toString();
      });

      ffmpeg.on('close', (code) => {
        if (code === 0) {
          console.log('✓ ffmpeg found');
          const version = output.split('\n')[0];
          console.log(`  ${version}`);
          resolve(true);
        } else {
          resolve(false);
        }
      });

      ffmpeg.on('error', () => {
        resolve(false);
      });
    });
  }

  // Process images in batches
  async convertAll() {
    // Check if ffmpeg is installed
    const ffmpegAvailable = await this.checkFFmpeg();
    if (!ffmpegAvailable) {
      console.error('\n✗ ERROR: ffmpeg is not installed or not in PATH.');
      console.error('\nPlease install ffmpeg:');
      console.error('  - macOS: brew install ffmpeg');
      console.error('  - Ubuntu/Debian: sudo apt-get install ffmpeg');
      console.error('  - Windows: Download from https://ffmpeg.org/download.html');
      return;
    }

    const downloadsDir = path.resolve(__dirname, CONFIG.DOWNLOADS_DIR);

    if (!fs.existsSync(downloadsDir)) {
      console.error(`\n✗ Downloads directory not found: ${downloadsDir}`);
      return;
    }

    console.log('\nSearching for Animated.png files...');
    const images = this.findAnimatedImages(downloadsDir);
    this.totalImages = images.length;

    if (images.length === 0) {
      console.log('No Animated.png files found.');
      return;
    }

    console.log(`\n${'='.repeat(60)}`);
    console.log('CONVERSION CONFIGURATION');
    console.log('='.repeat(60));
    console.log(`Total animated images: ${images.length}`);
    console.log(`Resolutions per image: ${CONFIG.RESOLUTIONS.length}`);
    console.log(`Resolutions: ${CONFIG.RESOLUTIONS.join(', ')}px`);
    console.log(`WebP Quality: ${CONFIG.WEBP_QUALITY}`);
    console.log(`Compression level: ${CONFIG.COMPRESSION_LEVEL}`);
    console.log(`Concurrent images: ${CONFIG.CONCURRENT_CONVERSIONS}`);
    console.log(`Total files to generate: ${images.length * CONFIG.RESOLUTIONS.length * 2} (APNG + WebP)`);
    console.log('='.repeat(60));

    // Process in batches
    for (let i = 0; i < images.length; i += CONFIG.CONCURRENT_CONVERSIONS) {
      const batch = images.slice(i, i + CONFIG.CONCURRENT_CONVERSIONS);
      await Promise.all(batch.map(img => this.convertImage(img)));
      
      const progress = Math.min(i + CONFIG.CONCURRENT_CONVERSIONS, images.length);
      console.log(`\n${'*'.repeat(60)}`);
      console.log(`Progress: ${progress}/${images.length} images processed`);
      console.log('*'.repeat(60));
    }

    this.printSummary();
  }

  // Print summary
  printSummary() {
    console.log('\n' + '='.repeat(60));
    console.log('FINAL SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total images found: ${this.totalImages}`);
    console.log(`✓ Successfully processed: ${this.processedCount}`);
    console.log(`✗ Failed completely: ${this.errorCount}`);
    console.log('');
    console.log('Phase 1 (APNG):');
    console.log(`  ✓ Generated: ${this.stats.apngGenerated}`);
    console.log(`  ✗ Failed: ${this.stats.apngFailed}`);
    console.log('');
    console.log('Phase 2 (WebP):');
    console.log(`  ✓ Generated: ${this.stats.webpGenerated}`);
    console.log(`  ✗ Failed: ${this.stats.webpFailed}`);
    console.log('');
    console.log(`Expected total files: ${this.totalImages * CONFIG.RESOLUTIONS.length * 2}`);
    console.log(`Actual files created: ${this.stats.apngGenerated + this.stats.webpGenerated}`);
    console.log('='.repeat(60));

    if (this.errors.length > 0) {
      console.log('\nErrors occurred in the following images:');
      for (const error of this.errors) {
        console.log(`\n${path.relative(CONFIG.DOWNLOADS_DIR, error.image)}`);
        for (const failure of error.failures) {
          console.log(`  - ${failure.size}x${failure.size}: ${failure.error}`);
        }
      }
      
      fs.writeFileSync(
        './animated-conversion-errors.json',
        JSON.stringify(this.errors, null, 2)
      );
      console.log('\nErrors saved to: ./animated-conversion-errors.json');
    } else {
      console.log('\n🎉 All conversions completed successfully!');
    }
  }
}

// Main execution
const converter = new AnimatedConverter();
converter.convertAll();
