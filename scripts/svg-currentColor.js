const fs = require('fs');
const path = require('path');

// Configuration
const CONFIG = {
  SEARCH_DIR: '../downloads', // Root directory to start searching
  TARGET_FILENAME: 'HighContrast.svg',
  OLD_COLOR: /#212121/gi, // Regex for case-insensitive replacement
  NEW_COLOR: 'currentColor'
};

class SvgColorSwapper {
  constructor() {
    this.processedCount = 0;
    this.skippedCount = 0;
  }

  // Find all HighContrast.svg files recursively
  findFiles(dir, fileList = []) {
    const items = fs.readdirSync(dir);

    for (const item of items) {
      const fullPath = path.join(dir, item);
      const stat = fs.statSync(fullPath);

      if (stat.isDirectory()) {
        this.findFiles(fullPath, fileList);
      } else if (item === CONFIG.TARGET_FILENAME) {
        fileList.push(fullPath);
      }
    }
    return fileList;
  }

  process() {
    const searchPath = path.resolve(__dirname, CONFIG.SEARCH_DIR);

    if (!fs.existsSync(searchPath)) {
      console.error(`Directory not found: ${searchPath}`);
      return;
    }

    console.log(`Searching for ${CONFIG.TARGET_FILENAME} files...`);
    const files = this.findFiles(searchPath);

    if (files.length === 0) {
      console.log('No matching files found.');
      return;
    }

    console.log(`Found ${files.length} files. Starting replacement...\n`);

    files.forEach(filePath => {
      const relativePath = path.relative(searchPath, filePath);
      const content = fs.readFileSync(filePath, 'utf8');

      if (CONFIG.OLD_COLOR.test(content)) {
        const updatedContent = content.replace(CONFIG.OLD_COLOR, CONFIG.NEW_COLOR);
        fs.writeFileSync(filePath, updatedContent, 'utf8');
        
        console.log(`✓ Updated: ${relativePath}`);
        this.processedCount++;
      } else {
        console.log(`- Skipped (Color not found): ${relativePath}`);
        this.skippedCount++;
      }
    });

    this.printSummary();
  }

  printSummary() {
    console.log('\n' + '='.repeat(40));
    console.log('PROCESS COMPLETE');
    console.log('='.repeat(40));
    console.log(`Total files found: ${this.processedCount + this.skippedCount}`);
    console.log(`Updated:           ${this.processedCount}`);
    console.log(`No changes needed: ${this.skippedCount}`);
    console.log('='.repeat(40));
  }
}

// Run the script
const swapper = new SvgColorSwapper();
swapper.process();