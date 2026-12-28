# Đánh giá và nghỉ phép - Phòng Tổ chức - Nhân sự

Hệ thống đánh giá công việc hằng tháng và nghỉ phép. Đánh giá gồm hai khối: giảng viên, nghiên cứu viên, trợ giảng (`GV`) và hành chính, hỗ trợ, phục vụ (`HCHTPV`).

**Trình duyệt → Cloudflare Worker → Apps Script → Google Sheet**

| Thư mục | Nội dung |
|---|---|
| `public/` | Giao diện. `mau-phieu.js` là nội dung hai mẫu phiếu |
| `src/worker.js` | Cổng `/api`, giữ khóa bí mật |
| `apps-script/` | Phần xử lý, dán vào Apps Script |
| `tests/` | Chạy thử bằng dữ liệu giả |

**Không đưa dữ liệu nhân sự, ID Sheet hay khóa bí mật vào repo này.**

## Ai quản lý gì

| | HR đơn vị (`HR`) | HR tổng (`HR tổng`) |
|---|---|---|
| Đơn nghỉ, số phép | Đơn vị mình | Tất cả |
| Tiến độ, báo cáo, nhắc nộp phiếu | Đơn vị mình | Tất cả hoặc từng đơn vị |
| Thời gian kỳ, khóa sổ | Riêng cho đơn vị mình | Đặt chung, hoặc cho từng đơn vị |
| Nhân sự, vị trí, đặt lại mật khẩu | Đơn vị mình | Tất cả |
| Gán vai trò HR, chuyển đơn vị, kiêm nhiệm, người chấm ở đơn vị khác | Không | Có |
| Ngày lễ, nghỉ hè | Chỉ xem | Có |
| Kết thúc năm | Không | Có |
| Nhật ký | Việc do người của đơn vị mình làm | Tất cả |

- HR đơn vị là người có `VaiTro` = `HR`, quản lý đơn vị ghi ở cột `DonVi` của dòng đó.
- HR không tự xử lý đơn nghỉ của mình: đơn của HR đơn vị do HR tổng xác nhận. Đơn của HR tổng do HR đơn vị của Phòng xác nhận; không có thì trưởng đơn vị duyệt là xong.
- HR tổng khóa sổ chung thì mọi đơn vị đều khóa, HR đơn vị không mở lại được.

## Cài đặt lần đầu

Làm theo đúng thứ tự.

### 1. Google Sheet

1. Mở Sheet đã có sẵn các tab của app (`NhanSu`, `ViTri`, `DonNghi`, `NgayNghi`...). Vào **Chia sẻ**, để Quyền truy cập chung là **Bị hạn chế**.
2. Kiểm tra có hai tab `NhanSu` và `ViTri`. Không đổi tên cột.

### 2. Apps Script

1. Trong Sheet, vào **Tiện ích mở rộng → Apps Script**. Xóa code mẫu, dán toàn bộ `apps-script/Code.gs`, bấm Lưu.
2. Vào **Cài đặt dự án** (biểu tượng bánh răng), phần **Thuộc tính của tập lệnh**, thêm:
   - `PROXY_KEY`: một chuỗi ngẫu nhiên dài từ 40 ký tự. Giữ lại để dùng ở bước 3. Không gửi qua chat, không ghi vào repo.
   - `SHEET_CU`: ID của Sheet nghỉ phép **đang chạy** (đoạn giữa `/d/` và `/edit` trong link).
   - `DIA_CHI_APP`: địa chỉ trang web, thêm sau khi xong bước 3. Chưa có thì email không kèm link.
3. Ở trình soạn thảo, chọn hàm `caiDat`, bấm **Chạy**, cho phép các quyền được hỏi. Hàm này tạo các tab còn thiếu, không đụng tới dữ liệu đã có: `TaiKhoan`, `KyDanhGia`, `Phieu`, `NhatKy`, `DonNghi`, `NgayNghi`.
4. **Triển khai → Tùy chọn triển khai mới → Ứng dụng web**: Thực thi với tư cách **Tôi**, Người có quyền truy cập **Bất kỳ ai**. Sao chép địa chỉ kết thúc bằng `/exec`.

Hàm `caiDat` tự thêm thuộc tính `BI_MAT`. **Không xóa hay sửa `BI_MAT`**: mất nó thì mọi mật khẩu đã đổi đều hỏng, HR phải đặt lại cho từng người.

"Bất kỳ ai" là bắt buộc để Cloudflare gọi được. Yêu cầu không có `PROXY_KEY` đúng sẽ bị từ chối.

### 3. Cloudflare

1. **Workers & Pages → Create → Import a repository**, chọn repo này, nhánh `main`.
2. Build command để trống, deploy command: `npx wrangler deploy`.
3. Sau lần triển khai đầu, vào **Settings → Variables and Secrets**, thêm hai mục loại **Secret**:
   - `GAS_URL`: địa chỉ `/exec` ở bước 2
   - `PROXY_KEY`: đúng chuỗi đã đặt ở Apps Script
4. Chép địa chỉ trang (dạng `https://danhgia-tcns.….workers.dev/`) vào thuộc tính `DIA_CHI_APP` ở Apps Script.

### 4. Đăng nhập lần đầu

- Mật khẩu lần đầu trùng tên đăng nhập (cột `TenDangNhap` trong tab `NhanSu`). Đăng nhập xong phải đổi mật khẩu ngay.
- HR đặt lại mật khẩu thì mật khẩu cũng trở về đúng tên đăng nhập.
- Tài khoản chưa đổi mật khẩu thì ai biết tên đăng nhập cũng vào được. Trưởng đơn vị và HR cần đăng nhập, đổi mật khẩu **trước** khi gửi địa chỉ trang cho mọi người. Trang **Nhân sự** ghi rõ ai "Chưa đổi mật khẩu".

### 5. Tháng bắt đầu

App nhận phiếu từ tháng **01/2027** (mở nộp ngày 25/01/2027). Muốn thử với phiếu tháng 12/2026, thêm thuộc tính tập lệnh `THANG_BAT_DAU` = `2026-12`. Thử xong thì xóa các dòng thử trong tab `Phieu` và xóa thuộc tính này.

### 6. Thời gian của mỗi kỳ

Mặc định phiếu tháng M mở nộp từ ngày 25 tháng M, nộp đến hết ngày 10 và duyệt đến ngày 15 của tháng sau. HR đổi từng tháng bằng nút **Cài thời gian** ở trang Đánh giá: HR tổng đặt chung, HR đơn vị đặt riêng cho đơn vị mình.

- Chưa tới ngày mở, hoặc qua hạn nộp: app không nhận phiếu. Muốn cho nộp trễ thì dời hạn nộp.
- Qua hạn duyệt: người chấm vẫn duyệt được cho đến khi HR khóa sổ.

## Nghỉ phép

### Chạy thử

1. Đã chạy `caiDat` và đặt thuộc tính `SHEET_CU`.
2. Chạy `chepNghiPhep`. Hàm này **chỉ đọc** Sheet nghỉ phép đang chạy, chép ngày lễ và toàn bộ đơn sang, bổ sung email và ngày vào làm còn trống trong `NhanSu`, rồi đối chiếu số phép. Số CCCD không được chép sang. Xem kết quả trong Nhật ký thực thi. Có gì không khớp thì hàm dừng và không ghi gì.
3. Triển khai Phiên bản mới.

Khi chạy thử, app hiện dải vàng "Đang chạy thử". Chạy lại `chepNghiPhep` lúc nào cũng được: đơn thử bị xóa, thay bằng dữ liệu mới nhất của app cũ.

### Chuyển hẳn

1. Khóa app cũ: trong Apps Script của app nghỉ phép, vào **Triển khai → Quản lý các tùy chọn triển khai → Lưu trữ**.
2. Chạy `moNghiPhepChinhThuc`. Hàm này chép lần cuối, xóa đơn thử và khóa việc chép đè.
3. Báo mọi người dùng app mới.

### Gửi email

Ai có email trong `NhanSu` thì nhận. Tạo đơn: báo người duyệt. Trưởng đơn vị đồng ý: báo người tạo đơn và HR. HR đơn vị nhận mail; đơn vị không có HR thì HR tổng nhận. HR xác nhận hoặc trả lại, xử lý trả phép: báo người tạo đơn.

### Quy tắc

- Năm học 01/7 - 30/6. 12 ngày, cộng 1 ngày cho mỗi đủ 5 năm. Không tính thứ bảy, chủ nhật, ngày lễ.
- Trưởng đơn vị của **đơn vị công tác** duyệt, rồi HR xác nhận. Đơn của Trưởng đơn vị do trưởng `Ban Giám hiệu` duyệt; chưa khai Ban Giám hiệu thì tự duyệt rồi HR đơn vị xác nhận. HR duyệt thay được trong đơn vị mình, nhưng không xử lý đơn của chính mình.
- Phép tính là đã dùng khi Trưởng đơn vị duyệt.
- Giảng viên không tạo đơn phép trong kỳ nghỉ hè, và được đăng ký nghỉ bù hè trong tháng 6. Trợ giảng không tính là giảng viên.
- Trả phép (toàn bộ, một số ngày, nửa ngày) trước ngày bắt đầu nghỉ, HR đồng ý thì hoàn lại.

## Cập nhật về sau

- Sửa `public/` hoặc `src/`: đẩy lên repo, Cloudflare tự cập nhật.
- Sửa `Code.gs`: dán lại vào Apps Script, rồi **Triển khai → Quản lý các tùy chọn triển khai → Chỉnh sửa → Phiên bản mới**. Địa chỉ `/exec` giữ nguyên.
- Sửa tay tab `NhanSu`, `ViTri` trên Sheet: có hiệu lực sau tối đa 1 phút.

## Quy tắc

**Ai chấm phiếu**, xét theo từng dòng trong `ViTri`:

1. `NguoiCham` là chính người đó: tự duyệt.
2. `NguoiCham` là người khác: người đó chấm, phiếu hiện trong mục ghi ở `DonViCham`.
3. `NguoiCham` để trống:
   - Trưởng đơn vị của Ban Giám hiệu (Hiệu trưởng): trạng thái **Đã nộp cấp trên**, không ai trong app chấm.
   - Phiếu GV của Trưởng đơn vị ngay tại đơn vị mình: tự duyệt.
   - Phiếu còn lại của Trưởng đơn vị: trưởng `Ban Giám hiệu` chấm. Chưa khai thì ghi **Đã nộp cấp trên**.
   - Còn lại: Trưởng đơn vị của đơn vị đó chấm. Đơn vị chưa có trưởng thì HR đơn vị chấm.

**Phiếu:** mỗi vị trí (mã, đơn vị, loại phiếu) một phiếu mỗi tháng. Nộp được cho tháng này và tháng trước khi chưa khóa sổ. Sửa được cho đến khi được duyệt.

**Xếp loại:** A+ từ 90, A từ 70, B từ 50, C dưới 50. Loại A+ bắt buộc ghi căn cứ và không nằm trong nút duyệt nhiều phiếu.

**Kết thúc năm:** khóa sổ, sao lưu ra file `DanhGia_<năm>`, so từng ô, rồi mới cho dọn phiếu và nhật ký của năm đó. Nhân sự, tài khoản, vị trí không bị đụng tới.

## Chạy thử trên máy

Cần Node.js 20 trở lên. Không đụng tới dữ liệu thật.

```
npm test        # thử phần xử lý
npm run thu     # mở http://localhost:8788 với dữ liệu giả
```
