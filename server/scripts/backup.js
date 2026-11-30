const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const models = require('../models');

async function backupDatabase() {
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(process.env.MONGODB_URI);

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outDir = path.resolve(__dirname, '../../backups/db', stamp);
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = { createdAt: new Date().toISOString(), collections: {} };
  for (const [name, Model] of Object.entries(models)) {
    const docs = await Model.find().lean();
    fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify(docs, null, 2), 'utf8');
    manifest.collections[name] = docs.length;
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log('Database backup written to:', outDir);
  console.log(manifest);
  await mongoose.disconnect();
}

if (require.main === module) {
  backupDatabase().catch(err => {
    console.error('Backup failed:', err);
    process.exit(1);
  });
}

module.exports = { backupDatabase };
