// Tuyết rơi nhẹ, tự bật từ 15/12 đến hết 10/01 hằng năm (giờ Việt Nam). Đổi ngày ở hàm dungMua.
(() => {
  'use strict';
  const dungMua = () => { const n = new Date(Date.now() + 7 * 3600e3).toISOString().slice(5, 10); return n >= '12-15' || n <= '01-10'; };
  const itChuyenDong = matchMedia('(prefers-reduced-motion: reduce)');
  let khung = null, but, hat = [], rong, cao, truoc = 0, vong = 0;

  const taoHat = y => ({ x: Math.random() * rong, y, r: 1.2 + Math.random() * 2.2, roi: 14 + Math.random() * 24, lac: 6 + Math.random() * 14, pha: Math.random() * 6.3, mo: .55 + Math.random() * .4 });
  const chinhCo = () => {
    if (!khung) return;
    const ti = Math.min(devicePixelRatio || 1, 2);
    rong = innerWidth; cao = innerHeight;
    khung.width = rong * ti; khung.height = cao * ti; but.setTransform(ti, 0, 0, ti, 0, 0);
    const so = Math.round(Math.min(60, Math.max(22, rong / 24)));
    hat = hat.filter(h => h.x <= rong).slice(0, so);
    while (hat.length < so) hat.push(taoHat(Math.random() * cao));
  };
  const ve = luc => {
    vong = requestAnimationFrame(ve);
    if (luc - truoc < 32) return;                       // khoảng 30 hình/giây cho nhẹ máy
    const dt = Math.min(.1, (luc - truoc) / 1000); truoc = luc;
    but.clearRect(0, 0, rong, cao);
    hat.forEach((h, i) => {
      h.y += h.roi * dt; h.pha += dt * .8;
      if (h.y > cao + 5) h = hat[i] = taoHat(-5);
      but.globalAlpha = h.mo;
      but.beginPath(); but.arc(h.x + Math.sin(h.pha) * h.lac, h.y, h.r, 0, 6.3);
      but.fillStyle = '#bfdaea'; but.fill();             // xanh băng nhạt: thấy được trên cả nền sáng lẫn nền xanh đậm
    });
  };
  const xet = () => {
    const bat = dungMua() && !itChuyenDong.matches && !document.hidden;
    if (bat && !khung) {
      khung = document.createElement('canvas'); khung.className = 'tuyet'; khung.setAttribute('aria-hidden', 'true');
      but = khung.getContext('2d'); document.body.append(khung); chinhCo();
      truoc = performance.now(); vong = requestAnimationFrame(ve);
    } else if (!bat && khung) { cancelAnimationFrame(vong); khung.remove(); khung = null; }
  };
  addEventListener('resize', chinhCo);
  document.addEventListener('visibilitychange', xet);
  itChuyenDong.addEventListener('change', xet);
  setInterval(xet, 60000);                              // trang mở qua đêm cũng tự tắt đúng ngày
  xet();
})();
