// Chạy thử trên máy với dữ liệu giả: npm run thu, rồi mở http://localhost:8788
// Không đụng tới Google Sheet hay Cloudflare thật. Email nhắc nộp in ra ở cửa sổ này.
import http from 'node:http';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import worker from '../src/worker.js';
const { taoMoiTruong, duLieuDonVi } = createRequire(import.meta.url)('./gia-lap.cjs');

const m = taoMoiTruong(duLieuDonVi(), { gio: process.env.GIO || null });
m.chay('caiDat()');
[['LE', '2027-02-04', '2027-02-10', 'Tết Nguyên đán'], ['HE', '2027-06-07', '2027-06-25', 'Nghỉ hè giảng viên']].forEach((x, i) => { m.chinh.getSheetByName('NgayNghi').o[i + 1].splice(0, 5, '2026', ...x); });
console.log('Mật khẩu lần đầu trùng tên đăng nhập: ' + duLieuDonVi().NhanSu.slice(1).map(r => r[2]).join(', '));

const goc = new URL('../public/', import.meta.url), LOAI = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', txt: 'text/plain' };
const dau = Object.fromEntries(fs.readFileSync(new URL('_headers', goc), 'utf8').split('\n').filter(x => x.startsWith('  ')).map(x => { const i = x.indexOf(':'); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }));
const env = { GAS_URL: 'http://gas.thu/exec', PROXY_KEY: 'khoa-thu', ASSETS: { fetch: async r => {
  const f = new URL('.' + (new URL(r.url).pathname.replace(/\/$/, '/index.html')), goc);
  if (!f.href.startsWith(goc.href) || !fs.existsSync(f)) return new Response('Không có', { status: 404 });
  return new Response(fs.readFileSync(f), { headers: { 'content-type': LOAI[f.pathname.split('.').pop()] || 'application/octet-stream', ...dau } });
} } };
globalThis.fetch = async (u, o) => {
  if (u !== env.GAS_URL) throw new Error('Không gọi ra ngoài khi chạy thử');
  const truoc = m.mail.length, kq = m.post(JSON.parse(o.body));
  m.mail.slice(truoc).forEach(x => console.log('EMAIL ' + x.to + ' | ' + x.subject));
  m.log.splice(0).forEach(x => console.log('LOG ' + x));
  return new Response(JSON.stringify(kq));
};
const cong = Number(process.env.PORT || 8788);
http.createServer(async (q, s) => {
  const than = []; for await (const c of q) than.push(c);
  const r = await worker.fetch(new Request('http://localhost:' + cong + q.url, { method: q.method, headers: q.headers, body: than.length ? Buffer.concat(than) : undefined }), env);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(cong, () => console.log('SAN SANG http://localhost:' + cong));
