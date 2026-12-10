import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {mkdirSync, readFileSync, writeFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const derive = promisify(scrypt);
const path = name => fileURLToPath(new URL(name, import.meta.url));
mkdirSync(path('../data'), {recursive:true});
const keyFile = path('../data/signing.key');
if (!process.env.JWT_SECRET && !existsSync(keyFile))
  writeFileSync(keyFile, randomBytes(48).toString('hex'), {mode:0o600,flag:'wx'});
const secret = process.env.JWT_SECRET || readFileSync(keyFile,'utf8');
if (Buffer.byteLength(secret)<32) throw Error('JWT_SECRET должен содержать минимум 32 байта');
const db = new DatabaseSync(path('../data/studyflow.sqlite'));
db.exec('PRAGMA foreign_keys=ON');
if (!db.prepare("SELECT name FROM sqlite_master WHERE name='users'").get()) {
  db.exec('BEGIN');
  try {
    for (const file of ['schema','seed']) db.exec(readFileSync(path('../sql/'+file+'.sql'),'utf8'));
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
const app = express();
app.use(cors({origin:process.env.CORS_ORIGIN || 'http://localhost:3000'}));
app.use(express.json({limit:'16kb'}));
function fail(status,message) { throw Object.assign(new Error(message),{status}); }
function str(value,min,max,label) {
  if (typeof value!=='string' || value.trim().length<min || value.trim().length>max)
    fail(400,'Проверьте поле «'+label+'».');
  return value.trim();
}
function emailOf(value) {
  const email=str(value,3,100,'Email').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'Проверьте адрес почты.');
  return email;
}
const publicUser = id => db.prepare('SELECT id,email,name,group_name AS "group" FROM users WHERE id=?').get(id);
app.post('/api/auth/register',async(req,res)=>{
  const {email,name,password}=req.body || {};
  const address=emailOf(email), display=str(name,2,40,'Имя');
  if(typeof password!=='string'||password.length<8||password.length>128) fail(400,'Пароль должен содержать 8–128 символов.');
  const salt=randomBytes(16).toString('hex');
  const hash=(await derive(password,salt,64)).toString('hex');
  const row=db.prepare('INSERT INTO users(email,name,password_hash) VALUES(?,?,?)').run(address,display,salt+':'+hash);
  res.status(201).json(publicUser(row.lastInsertRowid));
});
app.post('/api/auth/login',async(req,res)=>{
  const {email,password}=req.body || {};
  const user=db.prepare('SELECT * FROM users WHERE email=?').get(emailOf(email));
  if(typeof password!=='string'||password.length>128) fail(400,'Проверьте пароль.');
  const [salt,hash]=(user?.password_hash || 'unknown:'+ '0'.repeat(128)).split(':');
  const candidate=await derive(password,salt,64);
  if(!timingSafeEqual(candidate,Buffer.from(hash,'hex')) || !user) fail(401,'Неверная почта или пароль.');
  res.json({token:jwt.sign({sub:String(user.id)},secret,{algorithm:'HS256',expiresIn:'2h'})});
});
app.use('/api',(req,res,next)=>{
  try {
    const token=/^Bearer (\S+)$/.exec(req.get('Authorization')||'')?.[1];
    req.user=publicUser(Number(jwt.verify(token,secret,{algorithms:['HS256']}).sub));
    if(!req.user) throw Error();
  } catch { return res.status(401).json({error:'Войдите в аккаунт. Сессия отсутствует или истекла.'}); }
  next();
});
app.get('/api/me',(req,res)=>res.json(req.user));
app.put('/api/me',(req,res)=>{
  const {name,email,group}=req.body || {};
  db.prepare('UPDATE users SET name=?,email=?,group_name=? WHERE id=?')
    .run(str(name,2,40,'Имя'),emailOf(email),str(group??'',0,30,'Группа'),req.user.id);
  res.json(publicUser(req.user.id));
});
app.param('id',(req,res,next,value)=>{
  if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value))) fail(400,'Некорректный номер записи.');
  next();
});
function found(row) { if(!row) fail(404,'Запись не найдена.'); return row; }
const subject=id=>found(db.prepare('SELECT * FROM subjects WHERE id=?').get(id));
app.get('/api/subjects',(req,res)=>res.json(db.prepare('SELECT * FROM subjects ORDER BY id').all()));
app.get('/api/subjects/:id',(req,res)=>res.json(subject(req.params.id)));
app.post('/api/subjects',(req,res)=>{
  const row=db.prepare('INSERT INTO subjects(name) VALUES(?)').run(str(req.body?.name,2,60,'Предмет'));
  res.status(201).json(subject(row.lastInsertRowid));
});
app.put('/api/subjects/:id',(req,res)=>{
  subject(req.params.id);
  db.prepare('UPDATE subjects SET name=? WHERE id=?').run(str(req.body?.name,2,60,'Предмет'),req.params.id);
  res.json(subject(req.params.id));
});
app.delete('/api/subjects/:id',(req,res)=>{
  subject(req.params.id); db.prepare('DELETE FROM subjects WHERE id=?').run(req.params.id);
  res.json({deleted:true});
});
const joined='SELECT t.id,t.title,t.date,t.priority,t.done,s.id AS subjectId,s.name AS subject FROM tasks t JOIN subjects s ON s.id=t.subject_id WHERE t.user_id=?';
const present=row=>({...row,done:Boolean(row.done)});
const task=(user,id)=>present(found(db.prepare(joined+' AND t.id=?').get(user,id)));
app.get('/api/tasks',(req,res)=>{
  const query=str(req.query.q??'',0,100,'Поиск');
  const rows=db.prepare(joined+' AND (instr(t.title,?)>0 OR instr(s.name,?)>0) ORDER BY t.date,t.id').all(req.user.id,query,query);
  res.json(rows.map(present));
});
app.get('/api/tasks/:id',(req,res)=>res.json(task(req.user.id,req.params.id)));
function taskValues(body={}) {
  const {title,subjectId,date,priority,done=false}=body||{};
  if(!Number.isSafeInteger(subjectId)||!db.prepare('SELECT id FROM subjects WHERE id=?').get(subjectId)) fail(400,'Выберите существующий предмет.');
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date) fail(400,'Проверьте дату.');
  if(!['normal','high','low'].includes(priority)||typeof done!=='boolean') fail(400,'Проверьте приоритет и статус.');
  return [str(title,3,80,'Название'),subjectId,date,priority,Number(done)];
}
app.post('/api/tasks',(req,res)=>{
  const row=db.prepare('INSERT INTO tasks(title,subject_id,date,priority,done,user_id) VALUES(?,?,?,?,?,?)').run(...taskValues(req.body),req.user.id);
  res.status(201).json(task(req.user.id,row.lastInsertRowid));
});
app.put('/api/tasks/:id',(req,res)=>{
  task(req.user.id,req.params.id);
  db.prepare('UPDATE tasks SET title=?,subject_id=?,date=?,priority=?,done=? WHERE id=? AND user_id=?').run(...taskValues(req.body),req.params.id,req.user.id);
  res.json(task(req.user.id,req.params.id));
});
app.delete('/api/tasks/:id',(req,res)=>{
  task(req.user.id,req.params.id); db.prepare('DELETE FROM tasks WHERE id=? AND user_id=?').run(req.params.id,req.user.id);
  res.json({deleted:true});
});
app.use('/api',(req,res)=>res.status(404).json({error:'Маршрут не найден.'}));
app.use(express.static(path('../../frontend')));
app.use((error,req,res,next)=>{
  if(error.errcode===2067) return res.status(409).json({error:'Такая почта или название уже используется.'});
  if([787,1811].includes(error.errcode)) return res.status(409).json({error:'Предмет используется в задачах.'});
  const status=error.status||500;
  if(status===500) console.error(error);
  res.status(status).json({error:error.type==='entity.parse.failed'?'Неверный формат JSON.':status<500?error.message:'Ошибка сервера.'});
});
app.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('StudyFlow: http://localhost:'+(process.env.PORT||3000)));
