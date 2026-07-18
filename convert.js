const Jimp = require('jimp');
const fs = require('fs');
const path = require('path');
const dir = './public/cobil_mascot';

fs.readdirSync(dir).forEach(file => {
    if (file.endsWith('.jpeg')) {
        const filePath = path.join(dir, file);
        Jimp.read(filePath).then(img => {
            img.scan(0, 0, img.bitmap.width, img.bitmap.height, function(x, y, idx) {
                if (this.bitmap.data[idx] > 240 && this.bitmap.data[idx+1] > 240 && this.bitmap.data[idx+2] > 240) {
                    this.bitmap.data[idx+3] = 0;
                }
            });
            const newPath = path.join(dir, file.replace('.jpeg', '.png'));
            img.write(newPath, () => {
                console.log('Converted', file, 'to', newPath);
                fs.unlinkSync(filePath);
            });
        }).catch(err => {
            console.error('Error processing', file, err);
        });
    }
});
