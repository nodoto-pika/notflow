# NoTFlow v2.0 — GitHub Pages + Supabase

Mã nguồn NoTFlow, thuộc chủ sở hữu GitHub nodoto-pika. Giữ giao diện và luồng chức năng của Nhịp Ngày v1.0: Hôm nay, Lịch tuần, Mục tiêu, Cài đặt; thêm đăng ký email, đăng nhập, xác minh, quên mật khẩu, đồng bộ và quản trị tài khoản. Không chứa dữ liệu cá nhân từ bản v1.

**Trạng thái:** dự án Supabase NoTFlow riêng đã được tạo; migration đã triển khai, kiểm thử phân quyền trực tiếp bằng dữ liệu tạm (rollback) thành công. Chưa triển khai GitHub Pages, chưa thử email hoặc đồng bộ qua trình duyệt thật. Không chạy lại 001_init.sql nếu đang sử dụng dự án đã được cấu hình. Không mở đăng ký rộng rãi trước khi hoàn thành danh sách kiểm thử dưới đây.

## 1. Tạo Supabase
1. Tạo project mới riêng cho NoTFlow trong https://supabase.com/dashboard, dưới tài khoản của chủ hệ thống.
2. Mở SQL Editor, chạy toàn bộ `supabase/001_init.sql` đúng một lần trong project mới. Không chạy trên cơ sở dữ liệu dự án khác.
3. Trong Authentication, bật Email/Password và xác minh email. Thiết lập độ dài mật khẩu tối thiểu ít nhất 8 ký tự; cấu hình CAPTCHA/chống lạm dụng, rate limits và SMTP riêng khi mở cho người dùng thật.
4. Tìm Project URL và **Publishable key** (hoặc legacy **anon key**) ở phần kết nối/API Keys. Điền 2 giá trị vào `config.js`. Không bao giờ điền service_role, sb_secret, mật khẩu PostgreSQL hay token quản trị. Key publishable/anon là công khai; bảo mật phụ thuộc vào RLS và các hàm quản trị đã cấu hình.
5. Sau khi biết URL GitHub Pages cuối cùng, vào Authentication > URL Configuration: Site URL và Redirect URLs đặt URL chính xác, ví dụ `https://nodoto-pika.github.io/notflow/`. Không dùng wildcard rộng cho production. Email xác minh và đặt lại mật khẩu cần cấu hình này.

## 2. Đưa mã nguồn lên GitHub
- Tạo repository `notflow` trong tài khoản GitHub nodoto-pika. Có thể dùng repo public để chạy GitHub Pages miễn phí nếu điều kiện gói hiện tại cho phép (code và các file cấu hình công khai sẽ đọc được). Không lưu bản export JSON hay khóa bí mật trong repo.
- Giải nén gói, upload **nội dung bên trong** thư mục này vào thư mục gốc của branch `main` (có `index.html`, `app.js`, `style.css`, `cloud.js`, `config.js`, `.nojekyll`, các migration và README).
- Settings > Pages > Build and deployment > Deploy from a branch > main > /(root) > Save.
- Lấy URL Pages, quay lại bước cấu hình URL Supabase. Bản trang tĩnh không cần build. Thư viện Supabase JS 2.121.0 được khóa phiên bản và tải từ jsDelivr; cần kiểm tra dependency định kỳ.
- Nếu muốn không công khai source, dùng hosting/gói hỗ trợ private repository. GitHub Pages phục vụ phần giao diện công khai; hệ thống xác thực mới kiểm tra quyền của dữ liệu.

## 3. Tạo tài khoản chủ sở hữu
- Tại website mới, đăng ký bằng email riêng của Thiện, xác minh email.
- Trong Supabase SQL Editor, mở `supabase/002_set_owner.sql`, thay YOUR_OWNER_EMAIL bằng email thật rồi chạy. Xem truy vấn cuối chỉ trả về tài khoản đã xác minh mong muốn. Không thiết lập quyền owner bằng JavaScript ở client.
- Đăng xuất rồi đăng nhập lại. Tab Quản trị sẽ xuất hiện nếu máy chủ xác nhận quyền.
- Giao diện quản trị liệt kê tối đa 1.000 tài khoản gần đây, kiểm tra xác minh, khóa/mở quyền truy cập dữ liệu ứng dụng. Khi khóa, RLS từ chối truy vấn dữ liệu; phiên Auth có thể còn tồn tại nhưng ứng dụng sẽ buộc đăng xuất khi kiểm tra. Không xóa tài khoản hoặc xem lịch của người khác qua tab này. Quản trị chuyên sâu (xóa tài khoản, backup, khôi phục, cấu hình auth) làm trong Supabase Dashboard. Tài khoản owner không thể tự bị khóa qua UI quản trị.
- Bật xác thực đa yếu tố cho tài khoản GitHub và Supabase quản trị. Không chia sẻ tài khoản quản trị.

## 4. Chuyển dữ liệu v1 của Thiện
Ở site cũ: Cài đặt > Xuất bản sao JSON. Ở site mới: đăng nhập tài khoản của Thiện > Cài đặt > Nhập bản sao JSON. Đừng upload JSON đó lên GitHub. Bản v1 vẫn nguyên vẹn; không thể tự đọc localStorage khác tên miền.

## 5. Thiết kế dữ liệu và bảo mật
- Mỗi user có một hàng notflow_workspaces theo UUID trong auth.users. Payload JSON gồm tên, lịch, mục tiêu, tiến độ và tùy chọn lọc.
- RLS bảo vệ SELECT/INSERT/UPDATE ở PostgreSQL theo auth.uid(); anon không được quyền; user chỉ thao tác hàng của mình, kể cả khi tự sửa mã JS hay gọi API. Các hàm admin kiểm tra owner trong schema không cung cấp qua API và không cho client tự thăng quyền.
- Dữ liệu tải trực tiếp từ máy chủ khi đăng nhập, tự lưu sau khi sửa; đồng bộ lại khoảng 15 giây khi trang đang mở, hoặc khi quay lại trang. Chỉ giữ nội dung trong bộ nhớ phiên, không lưu lịch trên localStorage. Supabase quản lý phiên đăng nhập trên trình duyệt.
- Chống ghi đè bằng số revision: chỉ lưu khi revision trên máy chủ đúng bằng bản đã đọc. Nếu có xung đột, người dùng có thể xuất bản JSON đang sửa rồi tải lại, không tự gộp. Khi mất mạng, thay đổi chưa lưu nằm trong bộ nhớ, có cảnh báo khi rời trang; **chưa hỗ trợ chế độ ngoại tuyến bền vững**. Xuất bản sao khi cần.
- Owner của GitHub/Supabase có quyền kỹ thuật sửa code, SQL và truy cập dữ liệu máy chủ; quyền riêng tư hiện tại không phải mã hóa đầu cuối. Nếu muốn cả chủ cơ sở dữ liệu cũng không đọc được nội dung, cần thiết kế E2EE và quản lý/khôi phục khóa riêng trước khi lên production.

## 6. Kiểm thử bắt buộc trước khi mời người dùng
- [ ] Tạo 2 tài khoản A/B và xác minh email; A/B có lịch riêng, dữ liệu của A không xuất hiện trong B.
- [ ] Mở hai trình duyệt đăng nhập A; sửa lịch từ máy 1, máy 2 nhận dữ liệu sau khi tải lại hoặc ~15 giây.
- [ ] Hai máy cùng sửa một revision; một thao tác lưu thành công, máy còn lại báo xung đột, có thể export bản chưa lưu.
- [ ] Đăng xuất A rồi đăng nhập B trên cùng máy; không còn nội dung A trên UI.
- [ ] Với token của B, thử SELECT/UPDATE/INSERT hàng UUID A qua Supabase API; không trả hàng/không cập nhật/không tạo được. Thử với anon cũng phải bị từ chối.
- [ ] B gọi RPC notflow_admin_list và notflow_admin_set_block phải nhận lỗi phân quyền. B không thể ghi vào schema chủ sở hữu.
- [ ] Owner mở tab quản trị, khóa B; B không truy cập được dữ liệu qua API; mở khóa B sau đó.
- [ ] Test liên kết xác minh và quên mật khẩu từ dịch vụ email thật trên điện thoại.
- [ ] Test responsive, mất mạng, khôi phục mạng, đăng xuất khi chưa lưu; kiểm tra Supabase Security Advisor, giới hạn request, sao lưu và chính sách quyền riêng tư.

Tài liệu chính thức:
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://supabase.com/docs/guides/database/secure-data
- https://supabase.com/docs/guides/getting-started/api-keys
- https://supabase.com/docs/guides/auth/redirect-urls

## NoTFlow v2.1 — Owner Dashboard

- Trang riêng: `/notflow/admin/` trên GitHub Pages. Đăng nhập cùng tài khoản NoTFlow; chỉ email đã xác minh và có ID trong `notflow_private.owners` mới được phép gọi API quản trị. Không auto-promote, không công khai email Owner trong code.
- Migration nâng cấp: `supabase/003_owner_dashboard.sql` (chạy một lần trên dự án NoTFlow v2.0 đang dùng; không chạy lại 001). Giữ nguyên workspace, người dùng, RLS và quyền cũ. Test rollback: `supabase/tests/owner_dashboard.sql`, `supabase/tests/isolation.sql`.
- Thống kê 7/30/90 ngày, múi giờ GMT+7, lượt vào hôm nay, nguồn (trực tiếp/tìm kiếm/mạng xã hội/GitHub/khác), thiết bị, khu vực từ múi giờ thiết bị. Không lưu URL đầy đủ, IP, UA, ID hay tên người truy cập trong bảng thống kê; mỗi tab gửi tối đa một lượt trong 30 phút khi hiển thị. Không đếm thời gian trước khi nâng cấp. Đây là lượt truy cập ước tính, không phải người dùng duy nhất; có thể bị bot hoặc yêu cầu RPC trực tiếp làm sai lệch. Nguồn không rõ khi trình duyệt không cung cấp referrer.
- Danh sách phân trang 50 tài khoản, tìm tên/email, trạng thái xác minh/cấm và ngày đăng nhập. Cấm giữ dữ liệu và chặn đọc/ghi qua RLS; mở khóa khôi phục truy cập. Xóa cứng yêu cầu nhập chính xác email; xóa workspace liên quan, không thể hoàn tác. Tài khoản Owner được bảo vệ; tài khoản đã xóa/khóa bị chặn dữ liệu kể cả JWT cũ. Cấm theo ID tài khoản, không phải danh sách cấm email.
- Nhật ký giữ thời gian, hành động, ID actor/target; chỉ Owner đọc. Email hiện tại được nối khi xem, không sao chép email đã xóa vào log.
- Không thêm dịch vụ trả phí. Supabase free có giới hạn; cấu hình SMTP/Xác minh email dùng dịch vụ mặc định chỉ phù hợp thử nghiệm nội bộ, cần SMTP phù hợp trước khi mở đăng ký công khai.

## Nhập lịch Excel (NoTFlow)

Từ **Hôm nay**, **Lịch tuần** hoặc **Cài đặt**, chọn **Nhập Excel**. Hỗ trợ XLSX và CSV UTF-8 (tối đa 8 MB; 2.000 dòng/80 cột mỗi sheet, tối đa 1.000 lịch nhận diện). Có thể tải CSV mẫu từ giao diện.

- Dạng danh sách: Thứ | Bắt đầu | Kết thúc | Nội dung | Nhóm (hoặc Khung giờ thay cho hai cột giờ).
- Dạng bảng tuần: Khung giờ | Thứ 2 | Thứ 3 | ... | Chủ nhật; mỗi ô chứa tên hoạt động.
- Chọn trang tính, kiểm tra bản xem trước, sửa tên/giờ/nhóm/ngày lặp; bỏ chọn mục không cần. Ngày cụ thể được chuyển thành thứ lặp hằng tuần; giờ trống hoặc không hợp lệ phải sửa trước khi nhập.
- Nhập bổ sung không ghi đè lịch cũ, bỏ qua ngày đã tồn tại với cùng tên và giờ. Chỉ dữ liệu lịch được lưu qua đồng bộ hiện có sau khi xác nhận; file gốc được xử lý tại trình duyệt, không gửi tới bên thứ ba, không lưu lại file.
- Chỉ đọc văn bản và giá trị đã lưu trong XLSX; không chạy macro/công thức. Không hỗ trợ .xls cũ hoặc file có mật khẩu. Nếu trình duyệt không hỗ trợ giải nén XLSX, dùng CSV UTF-8. Bảng phi chuẩn có thể cần sắp lại theo mẫu.
- Kiểm thử: `node tests/smoke.cjs`; `node tests/excel-import.cjs` (test XLSX cần jszip và xml-js trong môi trường dev; không cần các thư viện này khi chạy webapp).

## Đăng nhập / đăng ký bằng Google

NoTFlow dùng Google OAuth thông qua Supabase Auth. Không lưu mật khẩu Google, không yêu cầu quyền Gmail, Drive hay Calendar. Nút **Tiếp tục với Google** chỉ xuất hiện trên màn hình đăng nhập/đăng ký khi API settings xác nhận Google đã được bật. Tài khoản email/mật khẩu vẫn dùng như trước.

Cấu hình một lần (chủ dự án):
1. Mở Google Auth Platform (https://console.cloud.google.com/auth/overview), chọn hoặc tạo dự án NoTFlow. Thiết lập Branding với tên NoTFlow, thông tin liên hệ của chủ dự án, Audience phù hợp (External cho người dùng ngoài tổ chức). Chỉ cần các scope openid, email, profile. Nếu đang ở Testing, thêm đúng email thử nghiệm; để cho người dùng công khai truy cập, hoàn thành các yêu cầu của Google và xuất bản ứng dụng OAuth.
2. Tạo OAuth Client ID loại Web application. Authorized JavaScript origin: `https://nodoto-pika.github.io`. Authorized redirect URI: `https://bdhkqhtkhhpsztbhujhv.supabase.co/auth/v1/callback`.
3. Tại Supabase > Authentication > Sign In / Providers > Google, nhập Client ID và Client Secret, bật Google, lưu. Giữ Skip nonce checks và Allow users without an email ở trạng thái tắt. Không ghi Client Secret vào GitHub, file frontend hay tin nhắn.
4. Kiểm tra Authentication > URL Configuration: Site URL và Redirect URLs cho phép `https://nodoto-pika.github.io/notflow/`. Tải lại webapp.
5. Kiểm tra tài khoản Google mới và tài khoản email cũ đã xác minh với cùng địa chỉ email. Supabase quản lý liên kết danh tính; NoTFlow dùng UUID tài khoản và không tự gộp workspace. Kiểm tra đăng xuất, tài khoản bị khóa, quyền Owner và RLS không đổi. Thử cả Safari trên iPhone và máy tính.

Tài liệu: https://supabase.com/docs/guides/auth/social-login/auth-google ; https://supabase.com/docs/guides/auth/auth-identity-linking

## Tự xóa tài khoản (xác nhận email)

Trong **Cài đặt → Xóa tài khoản**, tài khoản thường có thể yêu cầu một email xác nhận. Máy chủ chỉ gửi tới email đã xác minh của người đang đăng nhập, tạo bí mật ngẫu nhiên 256-bit (chỉ lưu SHA-256 trong DB), giới hạn gửi lại 60 giây và hết hạn yêu cầu sau 15 phút. Email dùng mẫu Magic link/OTP hiện có của Supabase; người nhận mở liên kết để đến trang xác nhận riêng. Chỉ khi người dùng tích đồng ý và bấm Xóa vĩnh viễn mới xóa tài khoản cùng workspace và phiên xác thực; yêu cầu ban đầu và mở link không xóa dữ liệu. Chủ sở hữu và tài khoản đang bị khóa được bảo vệ khỏi tự xóa. Nhật ký quản trị lưu hành động delete (actor = target); không lưu nội dung cá nhân hay bí mật email.

- Migration: `supabase/004_self_account_deletion.sql` (additive, không thay đổi dữ liệu cũ). Edge Function: `supabase/functions/account-deletion/index.ts`, server-only service credential, xác thực JWT bằng Auth getUser; không nhận user ID hoặc email từ trình duyệt. Deploy config `verify_jwt=false` vì handler tự xác thực JWT. Không ghi service key vào GitHub.
- Supabase Auth URL Configuration: giữ Site URL/redirect hiện có; thêm `https://nodoto-pika.github.io/notflow/delete-account.html?confirmation=*`. Giữ mẫu Magic Link có `{{ .ConfirmationURL }}`. Trang xác nhận không chạy analytics và loại bỏ bí mật khỏi URL lịch sử ngay khi tải.
- Supabase SMTP mặc định chỉ gửi cho địa chỉ thành viên tổ chức và bị giới hạn tần suất. Để người dùng công khai đều nhận được mail, chủ dự án cần cấu hình Custom SMTP trong Authentication → Emails → SMTP Settings. Không bật dịch vụ trả phí tự động.
- Kiểm thử: `node tests/account-deletion.cjs`; chạy `supabase/tests/self_account_deletion.sql` (fixtures rollback). Kiểm thử gửi mail thật và xác nhận trên tài khoản thử nghiệm sau khi cấu hình SMTP.

## Quản trị viên, chuyển Chủ sở hữu và đổi email (v2.2)

- **Cài đặt → Đổi email**: Supabase Auth `updateUser` gửi liên kết xác nhận đến email hiện tại và mới (Secure email change phải bật). Giữ ID tài khoản, quyền và workspace. Không đổi danh tính Google đã liên kết; chuyển sang tài khoản Google khác bằng chuyển Owner nếu cần.
- **Trang quản trị → Tài khoản và phân quyền**: Owner có thể bổ nhiệm Admin, thu hồi Admin hoặc chuyển quyền Owner sang tài khoản đã đăng ký, xác minh email và không bị khóa. Bổ nhiệm và chuyển Owner phải xác nhận bằng email của Owner trước, rồi người nhận chấp nhận qua email riêng. Thu hồi Admin chỉ cần email Owner. Không thay đổi quyền khi chỉ yêu cầu hoặc mở link; bước cuối cần xác nhận rõ ràng. Liên kết 15 phút, chỉ dùng một lần.
- Admin xem thống kê, metadata tài khoản, nhật ký; quản lý (cấm/mở khóa/xóa) người dùng thường, không đọc lịch riêng và không cấp quyền, cấm hay xóa Owner/Admin khác. Owner được bảo vệ, thao tác chuyển quyền được thực hiện nguyên tử. Owner cũ trở thành người dùng thường, dữ liệu không tự chuyển sang tài khoản mới. Cựu Owner tự xóa bằng luồng xác nhận email hiện có; Dashboard không xóa trực tiếp cựu Owner.
- Migration `005_admin_roles.sql`, `006_protect_former_owner.sql`, `007_fix_former_owner_guard.sql` theo thứ tự. Các bảng private RLS, role action chỉ service credential ở Edge Function `role-management` (verify_jwt=false, handler tự kiểm tra JWT), không đưa secret key vào frontend. Nhật ký ghi grant_admin/revoke_admin/transfer_owner.
- Auth URL allowlist: `https://nodoto-pika.github.io/notflow/role-confirm.html?confirmation=*` (giữ redirect cũ), email magic-link và email confirmation bật. Nếu Custom SMTP chưa cấu hình, Supabase mặc định giới hạn người nhận; phải cấu hình trước khi sử dụng rộng rãi.
- Test: `node tests/role-management.cjs`, `node tests/smoke.cjs`, `supabase/tests/admin_roles.sql` (rollback-only). Kiểm thử email thực tế bằng tài khoản thử nghiệm trước khi chuyển quyền thật.
