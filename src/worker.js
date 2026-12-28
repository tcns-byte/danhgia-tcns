// Cổng /api: nhận yêu cầu từ trang web, gắn khóa bí mật rồi chuyển cho Apps Script.
const TOI_DA = 64 * 1024;

const tra = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
const loi = (thongBao, ma, status) => tra({ ok: false, loi: thongBao, ma }, status);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname !== '/api') return env.ASSETS.fetch(req);
    if (req.method !== 'POST') return loi('Yêu cầu không hợp lệ', 'SAI', 405);
    if (req.headers.get('origin') !== url.origin) return loi('Yêu cầu không hợp lệ', 'CAM', 403);
    if (!env.GAS_URL || !env.PROXY_KEY) return loi('Chưa cài đặt xong: Cloudflare thiếu GAS_URL hoặc PROXY_KEY', 'CHUA_CAI', 503);

    const chu = await req.text();
    if (chu.length > TOI_DA) return loi('Dữ liệu quá lớn', 'SAI', 413);
    let b;
    try { b = JSON.parse(chu); } catch { return loi('Yêu cầu không hợp lệ', 'SAI', 400); }
    if (!b || typeof b !== 'object') return loi('Yêu cầu không hợp lệ', 'SAI', 400);

    try {
      const r = await fetch(env.GAS_URL.trim(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ khoa: env.PROXY_KEY.trim(), hanhDong: b.hanhDong, token: b.token, duLieu: b.duLieu, ip: req.headers.get('cf-connecting-ip') || '' }),
        signal: AbortSignal.timeout(60000)
      });
      return tra(JSON.parse(await r.text()));
    } catch (e) {
      console.error('Apps Script:', e && e.message);
      return loi('Không kết nối được máy chủ. Vui lòng thử lại.', 'MAT_KET_NOI', 502);
    }
  }
};
