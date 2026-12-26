# Hướng Dẫn Toàn Diện Về Code Signing Certificate & Tự Động Cập Nhật Cho Aetherium Launcher

Tài liệu này cung cấp hướng dẫn đầy đủ về cách sở hữu chứng chỉ ký mã nguồn (**Code Signing Certificate**) cho Windows nhằm loại bỏ hoàn toàn màn hình cảnh báo **"Windows protected your PC (Microsoft Defender SmartScreen)"**, cùng hướng dẫn vận hành cơ chế **Tự động Cập nhật (Auto-Updater)**.

---

## 1. Bản Chất Của Code Signing Certificate Trên Windows

Khi người dùng tải và mở một file `.exe` hoặc `.msi` từ Internet:
- Nếu file **chưa được ký số** hoặc ký bằng chứng chỉ tự tạo (Self-Signed) chưa được tin cậy, Windows Defender SmartScreen sẽ hiện màn hình xanh cảnh báo:
  > *"Windows protected your PC — Microsoft Defender SmartScreen prevented an unrecognized app from starting. Publisher: Unknown Publisher"*
- Nếu file **đã được ký số** bằng chứng chỉ Authenticode hợp lệ (từ CA công nhận), màn hình UAC sẽ hiển thị tên nhà phát hành chính thức (Verified Publisher) và sau một lượng lượt tải nhất định, SmartScreen sẽ biến mất hoàn toàn.

---

## 2. 4 Phương Án Sở Hữu Code Signing Certificate

| Phương án | Chi phí | Thời gian cấp | Yêu cầu phần cứng | Phù hợp cho |
| :--- | :--- | :--- | :--- | :--- |
| **1. Self-Signed (Nội bộ)** | **0đ (Miễn phí)** | Ngay lập tức (< 5 giây) | Không | Test máy cá nhân, phòng lab, nội bộ |
| **2. SignPath.io** | **0đ (Miễn phí)** | 1 - 3 ngày | Không (Cloud CI/CD) | **Dự án Open Source trên GitHub (Khuyên dùng)** |
| **3. Azure Trusted Signing** | **$9.99 / tháng** | 1 - 2 ngày | Không (Cloud HSM) | Cá nhân / Doanh nghiệp nhỏ |
| **4. Commercial CAs (Sectigo/DigiCert)** | **$200 - $400 / năm** | 3 - 7 ngày | USB Token FIPS 140-2 Level 2 | Doanh nghiệp lớn |

---

### Phương Án 1: Self-Signed Certificate (Có sẵn trong dự án)
Dự án đã tích hợp sẵn công cụ tự tạo chứng chỉ nội bộ tại `scripts/setup-code-signing.ps1`.

**Cách thực hiện:**
1. Mở PowerShell với quyền Administrator.
2. Chạy lệnh:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\setup-code-signing.ps1 -InstallToTrustedRoot
   ```
3. Script sẽ:
   - Tạo chứng chỉ số RSA 2048 / SHA256 mang tên `"Aetherium Launcher Development"`.
   - Xuất file bí mật `certs/AetheriumLauncher-CodeSign.pfx` (đã được thêm vào `.gitignore` để bảo mật).
   - Xuất file công khai `certs/AetheriumLauncher-CodeSign.cer`.
   - Cài đặt `.cer` vào `CurrentUser\Root` (Trusted Root Certification Authorities) của máy bạn.
   - Tìm kiếm `signtool.exe` và tự động ký toàn bộ file `.exe` và `.msi` trong thư mục `release/`.
4. Sau khi cài vào Root, máy tính của bạn sẽ coi đây là nhà phát hành được tin cậy và không còn hiện cảnh báo khi cài đặt.

---

### Phương Án 2: SignPath.io (Miễn phí 100% cho Dự án GitHub Open Source) — KHUYÊN DÙNG
SignPath là chương trình phi lợi nhuận của SignPath Foundation tài trợ chứng chỉ ký số Authenticode hợp lệ của CA công cộng cho các dự án nguồn mở trên GitHub.

**Điều kiện:**
- Dự án được public trên GitHub (`anhpt-udu-ptit/AetheriumLauncher`).
- Có license mã nguồn mở (MIT, Apache 2.0, GPL,...).

**Các bước đăng ký & kích hoạt (đã tích hợp sẵn trong `.github/workflows/release.yml`):**
1. Đảm bảo đã bật **GitHub Pages** (Settings → Pages → Source: **GitHub Actions**) và push các thay đổi để homepage có hiệu lực tại `https://anhpt-udu-ptit.github.io/AetheriumLauncher/`.
2. Bật **MFA (2FA)** cho tài khoản GitHub và tài khoản SignPath của toàn bộ maintainer/approver (bắt buộc theo SignPath Terms).
3. Truy cập [https://signpath.org/apply](https://signpath.org/apply) để nộp đơn đăng ký với các thông tin chuẩn của dự án:
   - **Repository**: `https://github.com/anhpt-udu-ptit/AetheriumLauncher`
   - **Homepage**: `https://anhpt-udu-ptit.github.io/AetheriumLauncher/`
   - **Code signing policy**: `https://anhpt-udu-ptit.github.io/AetheriumLauncher/code-signing-policy.html` (hoặc `CODE_SIGNING_POLICY.md` trong repo)
   - **Privacy policy**: `https://anhpt-udu-ptit.github.io/AetheriumLauncher/privacy.html` (hoặc `PRIVACY.md` trong repo)
   - **License**: MIT (`LICENSE`)
4. Sau khi được duyệt (1–3 ngày làm việc), cài **SignPath GitHub App** cho repo và tạo:
   - Project slug: `aetherium-launcher`
   - Signing policy slug: `release-signing` (để chế độ **Manual approval** bắt buộc trước mỗi bản release)
   - Artifact configuration: dán nội dung từ [`docs/signpath-artifact-configuration.xml`](signpath-artifact-configuration.xml) để ký `mc-launcher.exe`, `*-setup.exe` và `*.msi` (đã ràng buộc `ProductName = "Aetherium Launcher"`).
5. Vào **GitHub Repo → Settings → Secrets and variables → Actions** và thêm:
   - **Secrets**: `SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID` (tuyệt đối không dán token vào chat hoặc commit lên Git).
   - **Variables (tùy chọn)**: `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`, `SIGNPATH_ARTIFACT_CONFIG_SLUG` nếu bạn đặt slug khác mặc định.
6. Vào tab **Actions → Release Windows → Run workflow**, nhập `tag` (ví dụ `v0.9.8`) — workflow sẽ kiểm tra PE metadata (`ProductName`), gửi artifact sang `signpath/github-action-submit-signing-request@v3`, chờ Approver duyệt thủ công, kiểm tra chữ ký bằng `Get-AuthenticodeSignature` và phát hành kèm mục **Code signing policy** trên trang Release.

**Mẫu Artifact Configuration XML trên SignPath** (file đầy đủ: [`docs/signpath-artifact-configuration.xml`](signpath-artifact-configuration.xml)):
```xml
<artifact-configuration xmlns="http://signpath.io/artifact-configuration/v1">
  <zip-file>
    <pe-file path="mc-launcher.exe">
      <metadata>
        <product-name>Aetherium Launcher</product-name>
      </metadata>
    </pe-file>
    <pe-file path="*-setup.exe">
      <metadata>
        <product-name>Aetherium Launcher</product-name>
      </metadata>
    </pe-file>
    <msi-file path="*.msi">
      <metadata>
        <product-name>Aetherium Launcher</product-name>
      </metadata>
    </msi-file>
  </zip-file>
</artifact-configuration>
```

---

### Phương Án 3: Microsoft Azure Trusted Signing (Dịch vụ Đám mây Chính thức)
Đây là giải pháp hiện đại nhất của Microsoft thay thế việc phải mua USB Token vật lý.

**Đặc điểm:**
- Chi phí chỉ **$9.99 / tháng** (thanh toán qua tài khoản Azure).
- Chứng chỉ được quản lý trong Cloud HSM đạt chuẩn FIPS 140-2 Level 3 của Microsoft.
- Được Windows Defender SmartScreen nhận diện và cấp độ uy tín (reputation) nhanh chóng.
- Hỗ trợ ký trực tiếp qua GitHub Actions bằng `azure/trusted-signing-action`.

**Cách đăng ký:**
1. Tạo tài khoản Microsoft Azure.
2. Tìm kiếm dịch vụ **Trusted Signing** (trước đây là Azure Code Signing).
3. Xác minh danh tính (Identity Validation) cá nhân hoặc pháp nhân công ty.
4. Tạo Certificate Profile và phân quyền truy cập Service Principal cho GitHub Actions.

---

### Phương Án 4: Commercial CAs (Sectigo, DigiCert, GlobalSign)
Từ tháng 6/2023, theo quy định của CA/Browser Forum, toàn bộ chứng chỉ Code Signing (kể cả Standard OV) đều **bắt buộc lưu trữ trên phần cứng HSM (Hardware Security Module) hoặc YubiKey FIPS Token**.

**Chi phí & Thủ tục:**
- Chi phí: $200 - $400 / năm + phí ship USB token khoảng $50-$100 từ Mỹ về Việt Nam.
- Thủ tục: Phải nộp hộ chiếu/CCCD công chứng dịch thuật tiếng Anh hoặc Giấy đăng ký kinh doanh.
- Khi ký phải cắm USB Token vào máy và nhập mã PIN. Do đó ít phù hợp cho các dự án indie/mã nguồn mở hơn SignPath hoặc Azure.

---

## 3. Cơ Chế Auto-Updater Của Aetherium Launcher

Launcher được trang bị hệ thống tự động kiểm tra và nâng cấp phiên bản không cần can thiệp phức tạp:

1. **Nguồn cập nhật**:
   - Sử dụng GitHub Releases API chính thức: `https://api.github.com/repos/{owner}/{repo}/releases/latest`.
   - Mặc định trỏ về: `anhpt-udu-ptit/AetheriumLauncher`.
   - Người dùng có thể tùy chỉnh repo trong mục **Cài đặt -> Tự động Cập nhật**.

2. **Quy trình hoạt động**:
   - **Khởi động**: Launcher tự động kiểm tra phiên bản ngầm sau khi mở (có thể bật/tắt trong Cài đặt).
   - **Phát hiện bản mới**: Nút huy hiệu thông báo `vX.X.X` phát sáng trên thanh tiêu đề, đồng thời mở cửa sổ **UpdateModal** hiển thị Changelog và dung lượng file.
   - **Định dạng linh hoạt**: Hỗ trợ cả `.msi` (Windows Installer - khuyên dùng) và `.exe` (NSIS Setup).
   - **Tải và cài đặt tự động**:
     - Launcher tải tệp cài đặt về thư mục `%TEMP%\aetherium-launcher-updater\`.
     - Thanh tiến trình hiển thị tốc độ tải thực tế và phần trăm hoàn thành.
     - Launcher tạo một process độc lập chạy trình cài đặt (ở chế độ `/passive` với MSI hoặc `/S` với Setup).
     - Launcher tự đóng để nhả khóa file cho installer ghi đè tệp mới.
     - Sau khi cài đặt hoàn tất, trình cập nhật tự khởi động lại phiên bản mới của Aetherium Launcher.
