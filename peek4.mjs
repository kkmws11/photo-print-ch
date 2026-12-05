import Database from 'better-sqlite3';

const db = new Database(String.raw`D:\photo-print-ch\data\photo-booth.db`, { readonly: true, fileMustExist: true });
const sessions = db.prepare('SELECT id, created_at, status FROM sessions ORDER BY created_at DESC LIMIT 4').all();
for (const s of sessions) {
  const files = db.prepare('SELECT type, filename, size FROM files WHERE session_id=? ORDER BY created_at').all(s.id);
  console.log(`${s.id}  ${s.created_at}  ${s.status}`);
  for (const f of files) console.log(`   - ${f.type}/${f.filename}  ${f.size}B`);
  if (!files.length) console.log('   (no files)');
}
db.close();
