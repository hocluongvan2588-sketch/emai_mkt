import Image from 'next/image';
import Link from 'next/link';
import { NotebookText } from 'lucide-react';

// AppShell chỉ hiển thị nội dung sau khi kiểm tra đăng nhập ở phía client,
// nên trang này không thể hiện ra ngay khi điều hướng.
export const instant = false;

type Shot = { src: string; alt: string; caption: string; w?: number; h?: number };

const SECTIONS = [
  { id: 'dang-nhap', title: '1. Đăng nhập và tạo tài khoản' },
  { id: 'bo-cuc', title: '2. Bố cục màn hình' },
  { id: 'tong-quan', title: '3. Tổng quan' },
  { id: 'hop-thu-tap-trung', title: '4. Hộp thư tập trung' },
  { id: 'chien-dich', title: '5. Chiến dịch' },
  { id: 'danh-ba', title: '6. Danh bạ khách hàng' },
  { id: 'hop-thu-gui', title: '7. Hộp thư gửi (Admin)' },
  { id: 'nguoi-dung', title: '8. Người dùng (Admin)' },
  { id: 'huy-nhan', title: '9. Chân email và hủy nhận' },
  { id: 'cau-hoi', title: '10. Câu hỏi thường gặp' },
];

function Screenshot({ src, alt, caption, w = 2880, h = 1800 }: Shot) {
  return (
    <figure className="my-5">
      <a
        href={src}
        target="_blank"
        rel="noreferrer"
        className="block overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs transition-shadow hover:shadow-md"
        title="Bấm để xem ảnh kích thước đầy đủ"
      >
        <Image
          src={src}
          alt={alt}
          width={w}
          height={h}
          sizes="(max-width: 1024px) 100vw, 900px"
          className="h-auto w-full"
        />
      </a>
      <figcaption className="mt-2 text-center text-xs text-slate-500">{caption}</figcaption>
    </figure>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-7"
    >
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <div className="guide-body mt-3 space-y-3 text-sm leading-relaxed text-slate-700">
        {children}
      </div>
    </section>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-slate-500">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ol>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {children}
    </div>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12.5px] text-slate-800">
      {children}
    </code>
  );
}

export default function GuidePage() {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
          <NotebookText className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Hướng dẫn sử dụng Vexim Mail Engine
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tài liệu dành cho nhân viên vận hành và quản trị. Đọc lần lượt từ mục 1 nếu mới dùng
            hệ thống lần đầu.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        {/* Mục lục */}
        <nav className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-2 text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Mục lục
            </div>
            <ul className="space-y-0.5 text-sm">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="block rounded-lg px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="min-w-0 space-y-6">
          <Section id="dang-nhap" title="1. Đăng nhập và tạo tài khoản">
            <p>
              Mở địa chỉ của hệ thống trên trình duyệt. Nếu chưa đăng nhập, hệ thống tự chuyển về
              trang đăng nhập.
            </p>
            <Steps
              items={[
                'Nhập Email và Mật khẩu đã được cấp.',
                <>
                  Bấm <b>Đăng nhập</b>. Phiên đăng nhập được giữ trong 7 ngày trên trình duyệt đó.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/01-dang-nhap.png"
              alt="Trang đăng nhập"
              caption="Hình 1. Trang đăng nhập"
            />
            <p>
              Hệ thống không cho tự đăng ký. Tài khoản do Admin tạo trong mục <b>Người dùng</b> và
              gửi cho từng nhân viên kèm mật khẩu tạm. Sau lần đăng nhập đầu, bấm{' '}
              <b>Đổi mật khẩu</b> ở góc dưới bên trái để đặt mật khẩu riêng (tối thiểu 8 ký tự).
            </p>
            <p>
              Riêng lần cài đặt đầu tiên, khi hệ thống chưa có tài khoản nào, trang đăng nhập hiện
              thêm tab <b>Tạo tài khoản Admin</b>. Tài khoản tạo ở đây là Admin đầu tiên. Sau đó tab
              này tự ẩn.
            </p>
            <Screenshot
              src="/huong-dan/02-dang-ky.png"
              alt="Tạo tài khoản Admin đầu tiên"
              caption="Hình 2. Tạo tài khoản Admin đầu tiên (chỉ hiện khi hệ thống chưa có tài khoản)"
            />
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Admin</b>: dùng được toàn bộ chức năng, kể cả Hộp thư gửi và Người dùng.
              </li>
              <li>
                <b>Vận hành</b>: làm việc với Chiến dịch, Hộp thư tập trung và Danh bạ. Không thấy
                menu Hộp thư gửi và Người dùng.
              </li>
            </ul>
          </Section>

          <Section id="bo-cuc" title="2. Bố cục màn hình">
            <p>Sau khi đăng nhập, màn hình gồm ba phần:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Thanh menu bên trái</b>: chuyển giữa các màn hình Tổng quan, Hộp thư tập trung,
                Chiến dịch, Danh bạ khách hàng, Hộp thư gửi và Người dùng (hai mục cuối chỉ Admin
                thấy).
              </li>
              <li>
                <b>Thanh trên cùng</b>: có nút <b>Hướng dẫn sử dụng</b> (biểu tượng quyển vở) để mở
                lại tài liệu này bất cứ lúc nào.
              </li>
              <li>
                <b>Góc dưới bên trái</b>: tên người dùng, vai trò, nút Đổi mật khẩu và nút Đăng
                xuất.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/00-nut-huong-dan.png"
              alt="Nút Hướng dẫn sử dụng trên thanh trên cùng"
              caption="Hình 3. Nút Hướng dẫn sử dụng nằm ở góc phải thanh trên cùng"
              w={2880}
              h={280}
            />
            <p>
              Trên điện thoại, menu được thu gọn. Bấm biểu tượng ba gạch ở góc phải để mở menu, biểu
              tượng quyển vở ngay bên cạnh để mở hướng dẫn.
            </p>
          </Section>

          <Section id="tong-quan" title="3. Tổng quan">
            <p>Màn hình đầu tiên sau khi đăng nhập, dùng để nắm nhanh tình hình gửi mail.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Bốn ô số liệu</b>: tổng email đã gửi, tỷ lệ phản hồi, số khách đang quan tâm và
                số tài khoản đã kích hoạt trên Sàn B2B.
              </li>
              <li>
                <b>Biểu đồ 14 ngày</b>: số email gửi và số phản hồi theo từng ngày, tách riêng nhóm
                Buyer quốc tế và Supplier Việt Nam. Rê chuột lên cột để xem số chính xác.
              </li>
              <li>
                <b>Cảnh báo sức khỏe hạ tầng</b>: liệt kê hộp thư đã dùng từ 85% hạn mức ngày hoặc
                đang lỗi kết nối SMTP/IMAP, kèm lý do cụ thể.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/03-tong-quan.png"
              alt="Màn hình Tổng quan"
              caption="Hình 4. Màn hình Tổng quan"
              w={2880}
              h={2200}
            />
            <Note>
              Khi một hộp thư báo <b>Lỗi kết nối</b>, thường là do mật khẩu ứng dụng (App Password)
              đã bị đổi hoặc hết hạn. Báo cho Admin để cập nhật lại trong mục Hộp thư gửi.
            </Note>
          </Section>

          <Section id="hop-thu-tap-trung" title="4. Hộp thư tập trung">
            <p>
              Mọi thư trả lời của khách gửi về các hộp thư vệ tinh đều được gom vào đây. Không cần
              đăng nhập từng hộp Gmail hay Outlook riêng lẻ. Chỉ những hội thoại khách đã trả lời mới
              hiện ở đây; email chiến dịch chưa có phản hồi không làm rối danh sách. Trang tự tải lại
              mỗi phút.
            </p>
            <p>
              Hệ thống nhận ra thư trả lời dựa trên mã của email mình đã gửi, nên thư của người khác
              cùng công ty với khách không bị nhầm thành thư trả lời. Thư báo vắng mặt (Out of
              Office) vẫn được lưu để xem nhưng không làm dừng chuỗi email nhắc. Thư báo lỗi gửi
              không tới (địa chỉ không tồn tại) sẽ chuyển khách sang trạng thái Lỗi mail.
            </p>
            <p>Màn hình chia làm ba cột:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Cột trái</b>: danh sách hội thoại. Chấm xanh là thư chưa đọc. Dùng các nút lọc
                phía trên (Tất cả, Chưa đọc, Buyer Mỹ, Supplier VN, Quan tâm) để thu hẹp danh sách.
              </li>
              <li>
                <b>Cột giữa</b>: nội dung trao đổi. Thư mình gửi đi nằm bên phải (nền xanh), thư
                khách trả lời nằm bên trái (nền trắng).
              </li>
              <li>
                <b>Cột phải</b>: hồ sơ khách hàng gồm công ty, mã HS, ngành hàng, quốc gia và ghi
                chú hải quan.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/04-hop-thu-tap-trung.png"
              alt="Hộp thư tập trung"
              caption="Hình 5. Hộp thư tập trung"
            />
            <p className="font-semibold text-slate-900">Trả lời khách</p>
            <Steps
              items={[
                'Bấm vào hội thoại cần trả lời ở cột trái.',
                'Gõ nội dung vào ô soạn thảo ở cuối cột giữa.',
                <>
                  Bấm <b>Gửi phản hồi</b>. Thư được gửi đi từ đúng hộp thư đã liên hệ khách lúc
                  đầu (hiển thị ở dòng &quot;Reply qua&quot;), nằm cùng hội thoại với thư của khách.
                </>,
              ]}
            />
            <Note>
              Nếu gửi không được, góc dưới màn hình hiện thông báo màu đỏ kèm lý do, ví dụ máy chủ
              mail từ chối mật khẩu. Khi đó báo Admin kiểm tra lại hộp thư gửi trong mục Hộp thư gửi.
            </Note>
            <p className="font-semibold text-slate-900">Mời khách lên Sàn B2B</p>
            <p>
              Khi khách đã đồng ý, bấm nút xanh lá <b>Tạo tài khoản &amp; Gửi link mời Sàn B2B</b>{' '}
              ở cột phải. Hệ thống tạo đường dẫn kích hoạt riêng cho khách, chuyển khách sang trạng
              thái Quan tâm và điền sẵn thư mời vào ô soạn thảo. Đọc lại, chỉnh sửa nếu cần rồi bấm
              Gửi phản hồi. Đường dẫn chỉ dùng được một lần và hết hạn sau 72 giờ; quá hạn thì bấm
              tạo lại. Khi khách kích hoạt xong trên sàn, trạng thái tự chuyển thành Đã lên sàn B2B.
            </p>
            <Screenshot
              src="/huong-dan/05-gui-link-moi.png"
              alt="Thư mời Sàn B2B được điền sẵn"
              caption="Hình 6. Thư mời kèm đường dẫn kích hoạt được điền sẵn vào ô soạn thảo"
            />
          </Section>

          <Section id="chien-dich" title="5. Chiến dịch">
            <p>
              Một chiến dịch là một chuỗi email gửi tự động tới một nhóm khách hàng: email mở đầu
              và các email nhắc lại sau vài ngày. Khi khách trả lời, các email nhắc còn lại cho
              khách đó sẽ tự dừng.
            </p>
            <p>
              Danh sách chiến dịch hiển thị trạng thái (Đang chạy hoặc Tạm dừng), đối tượng và khung
              giờ gửi. Cột <b>Đã gửi</b> là số khách đã nhận email mở đầu trên tổng số khách trong
              chiến dịch. Cột <b>Phản hồi</b> là số khách đã trả lời. Bấm <b>Tạm dừng</b> hoặc{' '}
              <b>Tiếp tục</b> để điều khiển từng chiến dịch.
            </p>
            <p>
              Chiến dịch chưa có khách hàng nào sẽ hiện dòng cảnh báo màu cam. Chiến dịch như vậy
              không gửi được email, cần bấm <b>Thêm khách</b> để bổ sung.
            </p>
            <Screenshot
              src="/huong-dan/06-danh-sach-chien-dich.png"
              alt="Danh sách chiến dịch"
              caption="Hình 7. Danh sách chiến dịch"
            />

            <p className="font-semibold text-slate-900">Tạo chiến dịch mới</p>
            <p>
              Bấm <b>Tạo chiến dịch mới</b> ở góc phải. Trình tạo gồm 4 bước, dùng nút{' '}
              <b>Tiếp theo</b> và <b>Quay lại</b> ở cuối khung để di chuyển.
            </p>

            <p>
              <b>Bước 1. Chọn tệp khách hàng.</b> Đặt tên chiến dịch và chọn đối tượng là Buyer quốc
              tế hoặc Supplier Việt Nam. Bên dưới là danh sách khách trong Danh bạ thuộc đối tượng đó.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Tích chọn từng khách, hoặc bấm <b>Chọn tất cả</b> để chọn mọi khách đang hiện.</li>
              <li>
                Gõ vào ô lọc (ví dụ mã HS <Code>0801</Code> hoặc <Code>US</Code>) rồi bấm Chọn tất cả
                để chọn nhanh theo nhóm.
              </li>
              <li>
                Mặc định chỉ hiện khách <b>chưa liên hệ</b>. Muốn gửi cho cả khách đã từng nhận email,
                đổi ô bên cạnh sang &quot;Tất cả khách còn gửi được&quot;.
              </li>
              <li>
                Có danh sách mới thì bấm <b>Import CSV/Excel</b> ngay tại đây. Khách trong file được lưu vào
                Danh bạ và tự động được chọn cho chiến dịch.
              </li>
              <li>Khách có trạng thái Lỗi mail hoặc Hủy nhận không hiện trong danh sách này.</li>
              <li>Đổi đối tượng Buyer/Supplier sẽ bỏ chọn toàn bộ khách đã chọn trước đó.</li>
            </ul>
            <Screenshot
              src="/huong-dan/07-chien-dich-buoc-1.png"
              alt="Bước 1 tạo chiến dịch"
              caption="Hình 8. Bước 1: đặt tên, chọn đối tượng và chọn khách hàng"
            />

            <p>
              <b>Bước 2. Soạn chuỗi email.</b> Nhập tiêu đề và nội dung cho email mở đầu, sau đó
              soạn các email nhắc. Mặc định có 2 email nhắc (cả chuỗi 3 email), bấm{' '}
              <b>Thêm email nhắc</b> để thêm, tối đa 3 email nhắc. Khung bên phải hiện email mở đầu
              đúng như khách nhận, cập nhật ngay khi bạn sửa nội dung.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Kiểu email mở đầu</b>: chọn <b>Chữ + nút bấm</b> (mặc định) hoặc <b>Chữ thường</b>.
                Kiểu Chữ + nút bấm gửi email gọn gàng có tên công ty ở đầu, nội dung chữ, một nút
                dẫn tới sàn Vexim Trade và chữ ký của hộp thư gửi. Không dùng ảnh nên ít bị lọc vào
                thư rác. Có thể đổi chữ trên nút và địa chỉ trang đích (mặc định veximtrade.com).
                Các email nhắc luôn là chữ thường để giống thư trả lời của người thật.
              </li>
              <li>
                <b>Link sàn riêng cho từng khách</b>: biến <Code>{'{{link_san}}'}</Code> được thay bằng
                một đường dẫn riêng của khách đó. Nút bấm trong email mở đầu đã dùng sẵn đường dẫn
                này. Trong email nhắc hoặc email kiểu chữ thường, bấm <Code>+ {'{{link_san}}'}</Code>{' '}
                để chèn.
              </li>
              <li>
                <b>Biến cá nhân hóa</b>: bấm các nút <Code>+ {'{{Tên_Công_Ty}}'}</Code>,{' '}
                <Code>+ {'{{Mã_HS}}'}</Code>, <Code>+ {'{{first_name}}'}</Code> để chèn. Khi gửi,
                hệ thống thay bằng thông tin thật của từng khách. Ngoài ra còn dùng được{' '}
                <Code>{'{{Ngành_Hàng}}'}</Code> và <Code>{'{{country}}'}</Code>. Khách thiếu thông
                tin thì email dùng chữ thay thế: với Buyer là &quot;there&quot;, &quot;your
                company&quot;, &quot;your products&quot;; với Supplier là &quot;anh/chị&quot;,
                &quot;Quý công ty&quot;, &quot;sản phẩm&quot;.
              </li>
              <li>
                <b>Kiểm tra dữ liệu</b>: khung màu vàng dưới phần soạn thảo cho biết bao nhiêu khách
                đã chọn đang thiếu thông tin cho các biến đang dùng. Với Buyer, khung này còn báo khách
                có dữ liệu viết tiếng Việt (ví dụ Ngành hàng ghi &quot;Hạt điều&quot;), vì email tiếng
                Anh sẽ bị lẫn chữ Việt. Sửa lại trong Danh bạ hoặc bỏ biến đó khỏi mẫu email.
              </li>
              <li>
                <b>Từ ngữ xoay vòng</b>: viết các phương án trong dấu ngoặc nhọn, cách nhau bằng
                dấu gạch đứng, ví dụ <Code>{'{Chào|Xin chào|Kính gửi}'}</Code>. Mỗi email sẽ lấy
                ngẫu nhiên một phương án, giúp các email không giống hệt nhau và giảm khả năng bị
                đưa vào thư rác.
              </li>
              <li>
                <b>Email nhắc</b> không cần nhập tiêu đề. Hệ thống tự gửi với tiêu đề{' '}
                <Code>Re: (tiêu đề email mở đầu)</Code>, từ đúng hộp thư đã gửi email đầu, và nối tiếp
                vào cùng cuộc hội thoại trong hộp thư của khách.
              </li>
              <li>
                <b>Số ngày chờ</b> của mỗi email nhắc tính từ email ngay trước nó. Nhãn{' '}
                <b>Gửi ngày ...</b> cho biết email đó đi vào ngày thứ mấy kể từ email mở đầu. Mặc định
                là ngày 1, 4 và 11.
              </li>
              <li>
                Nên dùng 3 email: email mở đầu, một email nhắc ngắn, và một email chào kết thúc.
                Phần lớn khách trả lời ở email thứ hai hoặc thứ ba. Gửi nhiều hơn 4 email cho người
                chưa từng trả lời dễ bị bấm báo thư rác, làm hỏng hộp thư gửi.
              </li>
              <li>
                Bấm <b>Bỏ email này</b> hoặc để trống nội dung thì email nhắc đó không được gửi.
                Khách trả lời ở bất kỳ email nào thì các email nhắc còn lại tự dừng.
              </li>
              <li>
                Bấm <b>Xem trước ngẫu nhiên</b> để xem thử một email hoàn chỉnh với dữ liệu khách
                mẫu. Bấm nhiều lần sẽ ra các phiên bản khác nhau.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/08-chien-dich-buoc-2.png"
              alt="Bước 2 soạn chuỗi email"
              caption="Hình 9. Bước 2: soạn email và xem trước kết quả"
              w={2880}
              h={2110}
            />

            <p>
              <b>Bước 3. Hộp thư và lịch gửi.</b>
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Tích chọn các hộp thư vệ tinh sẽ tham gia gửi. Mặc định đã chọn sẵn mọi hộp thư đang
                bật. Hệ thống ưu tiên hộp thư gửi ít nhất trong ngày nên email được chia đều.
              </li>
              <li>
                <b>Khung giờ gửi</b> tính theo múi giờ của khách. Ví dụ đặt 8 đến 17 giờ cho Buyer
                Mỹ thì email chỉ đi trong giờ hành chính bên Mỹ.
              </li>
              <li>
                <b>Khoảng nghỉ ngẫu nhiên</b> là thời gian chờ giữa hai email liên tiếp của cùng một
                hộp thư. Mỗi lần nghỉ là một khoảng ngẫu nhiên trong phạm vi đã đặt. Nên để từ 240 đến
                600 giây để giống người thật gửi.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/09-chien-dich-buoc-3.png"
              alt="Bước 3 chọn hộp thư và lịch gửi"
              caption="Hình 10. Bước 3: chọn hộp thư, khung giờ và khoảng nghỉ"
            />

            <p>
              <b>Bước 4. Kiểm tra và khởi chạy.</b> Xem lại số khách, số email trong chuỗi, thời
              gian dự kiến gửi hết email mở đầu, số hộp thư và công suất tối đa mỗi ngày (tổng hạn mức
              của các hộp thư đã chọn). Bấm <b>Bật Chiến Dịch Ngay</b> để bắt đầu.
            </p>
            <p>
              Nếu còn thiếu tên chiến dịch, khách hàng, nội dung email hoặc hộp thư, nút bật bị khóa
              và màn hình liệt kê những mục cần bổ sung.
            </p>
            <Screenshot
              src="/huong-dan/10-chien-dich-buoc-4.png"
              alt="Bước 4 kiểm tra và khởi chạy"
              caption="Hình 11. Bước 4: kiểm tra cấu hình trước khi chạy"
            />
            <Note>
              Đọc kỹ email ở bước 2 trước khi bật. Email đã gửi đi thì không thu hồi được. Nếu phát
              hiện sai sót sau khi chạy, bấm Tạm dừng ngay ở danh sách chiến dịch.
            </Note>

            <p className="font-semibold text-slate-900">Thêm khách vào chiến dịch đang chạy</p>
            <Steps
              items={[
                <>
                  Ở danh sách chiến dịch, bấm <b>Thêm khách</b> trên chiến dịch cần bổ sung.
                </>,
                'Chọn khách giống như bước 1 khi tạo chiến dịch, hoặc bấm Import CSV/Excel để nạp danh sách mới.',
                <>
                  Bấm <b>Thêm ... khách hàng</b>. Khách đã có trong chiến dịch sẽ được bỏ qua, khách
                  mới nhận email mở đầu ở lượt gửi kế tiếp.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/19-them-khach-vao-chien-dich.png"
              alt="Thêm khách vào chiến dịch đang chạy"
              caption="Hình 12. Thêm khách vào chiến dịch đang chạy"
            />
          </Section>

          <Section id="danh-ba" title="6. Danh bạ khách hàng">
            <p>Nơi xem toàn bộ khách hàng trong hệ thống và trạng thái chăm sóc của từng người.</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Gõ vào ô tìm kiếm để tìm theo tên công ty, email, mã HS hoặc ngành hàng.</li>
              <li>Dùng hai ô lọc bên phải để lọc theo vai trò (Buyer/Supplier) và trạng thái.</li>
            </ul>
            <Screenshot
              src="/huong-dan/11-danh-ba.png"
              alt="Danh bạ khách hàng"
              caption="Hình 13. Danh bạ khách hàng"
            />

            <p className="font-semibold text-slate-900">Thêm từng khách hàng</p>
            <Steps
              items={[
                <>
                  Bấm <b>Thêm khách hàng</b> ở góc phải.
                </>,
                'Chọn vai trò Buyer Quốc tế hoặc Supplier Việt Nam.',
                'Nhập email (bắt buộc) và các thông tin khác nếu có. Ô Tên được dùng cho biến {{first_name}} khi soạn email, nên điền tên gọi của người liên hệ.',
                'Quốc gia nhập mã 2 chữ cái như US, DE, VN hoặc tên nước. Bỏ trống thì Buyer mặc định là US, Supplier mặc định là VN. Múi giờ của khách được tự suy ra từ quốc gia.',
                <>
                  Bấm <b>Lưu khách hàng</b>.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/14-them-khach-hang.png"
              alt="Form thêm khách hàng"
              caption="Hình 14. Form thêm khách hàng"
            />
            <p>Nếu email đã có trong danh bạ, hệ thống báo lỗi và không tạo bản ghi thứ hai.</p>

            <p className="font-semibold text-slate-900">Import danh sách từ file CSV hoặc Excel</p>
            <Steps
              items={[
                <>
                  Bấm <b>Import CSV/Excel</b>. Lần đầu nên bấm <b>Tải file mẫu</b> để xem đúng định dạng.
                </>,
                'Kéo thả file (.csv, .xlsx, .xls) vào khung hoặc bấm vào khung để chọn file.',
                'Kiểm tra phần xem trước: số dòng hợp lệ, số dòng sai email, số dòng trùng. Các dòng lỗi được tô đỏ và sẽ không được lưu.',
                'Nếu tên cột trong file khác với mẫu, chọn lại ở phần "Ghép cột" cho đúng trường. Cột nào không cần thì để "Bỏ qua".',
                'Chọn vai trò áp dụng cho các dòng không ghi vai trò, và cách xử lý khi email đã có trong danh bạ.',
                <>
                  Bấm <b>Import</b> và chờ đến khi hiện bảng kết quả.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/15-import-chon-file.png"
              alt="Chọn file CSV để import"
              caption="Hình 15. Chọn file CSV và tải file mẫu"
            />
            <Screenshot
              src="/huong-dan/16-import-xem-truoc.png"
              alt="Xem trước dữ liệu import"
              caption="Hình 16. Xem trước, ghép cột và chọn cách xử lý email trùng"
            />
            <Screenshot
              src="/huong-dan/17-import-ket-qua.png"
              alt="Kết quả import"
              caption="Hình 17. Kết quả sau khi import"
            />
            <p>Một số điểm cần biết về file import:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Dòng tên cột nằm trong 10 dòng đầu, dòng tiêu đề phía trên được bỏ qua. Chỉ cột{' '}
                <b>email</b> là bắt buộc. Tên cột viết tiếng Việt
                có dấu, không dấu hay tiếng Anh đều được nhận ra, ví dụ <Code>Công ty</Code>,{' '}
                <Code>cong_ty</Code>, <Code>company_name</Code>.
              </li>
              <li>
                Cột vai trò ghi <Code>buyer</Code> hoặc <Code>supplier</Code> (hoặc &quot;người
                mua&quot;, &quot;nhà cung cấp&quot;).
              </li>
              <li>
                File Excel (.xlsx, .xls) tải lên trực tiếp được. File có nhiều trang tính thì chọn
                trang tính ở phần xem trước. Danh sách trên Google Sheets: mở file, chọn{' '}
                <b>Tệp &gt; Tải xuống &gt; Microsoft Excel (.xlsx)</b> rồi tải file đó lên.
              </li>
              <li>
                File có hai cột email, ví dụ <Code>Email người liên hệ</Code> và{' '}
                <Code>Email công ty</Code>: hệ thống gửi tới email người liên hệ, dòng nào trống thì
                dùng email công ty. Ô có nhiều email thì lấy email đầu tiên, các email còn lại ghi vào
                Ghi chú.
              </li>
              <li>
                Cột <Code>Tên người liên hệ</Code> (họ tên viết liền) được tự tách thành Tên và Họ.
                Cột <Code>Chức vụ</Code> được ghi vào Ghi chú.
              </li>
              <li>
                Cột quốc gia ghi mã nước (<Code>US</Code>, <Code>GB</Code>) hoặc tên nước tiếng Việt,
                tiếng Anh (Hoa Kỳ, Hà Lan, Vương quốc Anh, UAE...) đều được. Ô ghi hai nước như
                &quot;UAE / Ấn Độ&quot; thì lấy nước đầu tiên.
              </li>
              <li>
                Lưu CSV từ Excel thì chọn <b>File &gt; Save As &gt; CSV UTF-8</b> để giữ đúng dấu
                tiếng Việt.
              </li>
              <li>Mỗi lần import tối đa 20.000 dòng. File lớn hơn thì chia thành nhiều file.</li>
              <li>
                Chọn &quot;Cập nhật theo file&quot; thì khách đã có sẽ được ghi đè bằng dữ liệu
                trong file. Ô trống trong file không xóa dữ liệu cũ.
              </li>
            </ul>
            <p>Ý nghĩa các trạng thái:</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Trạng thái</th>
                    <th className="py-2">Ý nghĩa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[
                    ['Mới', 'Chưa gửi email nào.'],
                    ['Đang gửi', 'Đang nằm trong một chiến dịch, chưa trả lời.'],
                    ['Đã phản hồi', 'Khách đã trả lời. Các email nhắc còn lại tự dừng.'],
                    ['Quan tâm', 'Khách có nhu cầu, cần ưu tiên chăm sóc.'],
                    ['Đã lên sàn B2B', 'Khách đã kích hoạt tài khoản trên Sàn B2B.'],
                    ['Lỗi mail', 'Địa chỉ email không tồn tại hoặc bị từ chối. Hệ thống không gửi tiếp.'],
                    ['Hủy nhận', 'Khách yêu cầu không nhận email nữa.'],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <td className="py-2 pr-4 font-medium whitespace-nowrap text-slate-900">
                        {k}
                      </td>
                      <td className="py-2 text-slate-600">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="hop-thu-gui" title="7. Hộp thư gửi (Admin)">
            <p>
              Chỉ tài khoản Admin thấy mục này. Đây là danh sách các hộp thư dùng để gửi email. Mỗi
              thẻ cho biết số email đã gửi hôm nay so với hạn mức hôm nay, trạng thái làm nóng, điểm
              sức khỏe và loại hộp thư.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Thanh tiến độ chuyển màu cam khi đã dùng từ 85% hạn mức, màu đỏ khi lỗi.</li>
              <li>
                Công tắc ở góc phải mỗi thẻ dùng để bật hoặc tạm tắt hộp thư. Hộp thư đang tắt sẽ
                không được dùng để gửi.
              </li>
              <li>Số đã gửi trong ngày tự đặt lại về 0 vào đầu mỗi ngày.</li>
              <li>
                <b>Chữ ký cuối email</b>: mỗi thẻ có ô chữ ký, bấm <b>Thêm chữ ký</b> hoặc <b>Sửa</b>{' '}
                để nhập. Nên ghi 2 đến 4 dòng: họ tên, chức danh và công ty, số điện thoại và
                veximtrade.com. Dòng đầu được in đậm. Chữ ký được gắn vào cuối email chiến dịch và
                email trả lời từ Hộp thư tập trung.
              </li>
              <li>
                Công tắc của hộp thư đang báo lỗi: bật lại sau khi đã sửa mật khẩu để hệ thống thử gửi
                lại.
              </li>
            </ul>
            <Screenshot
              src="/huong-dan/12-hop-thu-gui.png"
              alt="Danh sách hộp thư gửi"
              caption="Hình 18. Danh sách hộp thư gửi"
            />
            <p className="font-semibold text-slate-900">Thêm hộp thư mới</p>
            <Steps
              items={[
                <>
                  Bấm <b>Thêm hộp thư mới</b>.
                </>,
                'Chọn nhà cung cấp: Google Workspace, Microsoft 365, Resend/SES hoặc SMTP riêng. Với ba lựa chọn đầu, hệ thống tự điền máy chủ gửi và nhận thư.',
                'Nhập địa chỉ email, tên hiển thị khi gửi (ví dụ: Lan Nguyễn - Vexim Global).',
                'Nhập App Password (mật khẩu ứng dụng) của hộp thư. Mật khẩu được mã hóa trước khi lưu.',
                'Đặt giới hạn gửi mỗi ngày. Với hộp thư vệ tinh nên để 30.',
                <>
                  Bấm <b>Kiểm tra kết nối</b>. Hệ thống đăng nhập thử vào hộp thư để gửi (SMTP) và
                  nhận thư (IMAP), rồi báo kết quả từng phần. Nếu báo lỗi, sửa theo lý do hiện ra rồi
                  kiểm tra lại.
                </>,
                <>
                  Bấm <b>Lưu hộp thư</b>.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/13-them-hop-thu.png"
              alt="Form thêm hộp thư mới"
              caption="Hình 19. Form thêm hộp thư mới, khung xanh tóm tắt các bước cấu hình cho nhà cung cấp đang chọn"
              w={2880}
              h={2500}
            />
            <p className="font-semibold text-slate-900">Hộp thư Google Workspace hoặc Gmail</p>
            <Steps
              items={[
                <>
                  Bật xác minh 2 bước cho tài khoản Google của hộp thư (
                  <a
                    href="https://support.google.com/accounts/answer/185839"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 underline"
                  >
                    hướng dẫn của Google
                  </a>
                  ).
                </>,
                <>
                  Tạo App Password (
                  <a
                    href="https://support.google.com/accounts/answer/185833"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-700 underline"
                  >
                    hướng dẫn của Google
                  </a>
                  ). Google hiện mật khẩu 16 ký tự chia 4 nhóm, dán nguyên vào ô App Password, hệ thống tự
                  bỏ dấu cách.
                </>,
                <>
                  Trong form thêm hộp thư chọn <b>Google Workspace</b>, nhập địa chỉ email, tên hiển thị
                  và App Password. Máy chủ và cổng hệ thống tự điền.
                </>,
                <>
                  Bấm <b>Kiểm tra kết nối</b>, cả hai dòng báo kết nối được thì bấm <b>Lưu hộp thư</b>.
                </>,
              ]}
            />
            <Note>
              Với Google Workspace, nếu tài khoản không có mục App Password, Admin của Workspace cần cho
              phép trong trang quản trị. Bản ghi MX của tên miền phải trỏ về Google thì thư khách trả lời
              mới về hộp thư này.
            </Note>
            <p>
              Trong form thêm hộp thư, khung màu xanh dưới các nút nhà cung cấp tóm tắt các bước cần làm
              cho từng nhà cung cấp, kèm đường dẫn tới hướng dẫn chính thức.
            </p>

            <p className="font-semibold text-slate-900">
              Email đặt ở nhà cung cấp khác (Tenten, Mắt Bão, PA Việt Nam, Zoho...)
            </p>
            <p>
              Chọn <b>SMTP Riêng</b>. Form hiện thêm ô nhập máy chủ gửi, máy chủ nhận, cổng và tên
              đăng nhập. Các thông tin này có trong email bàn giao dịch vụ hoặc trang quản trị email
              của nhà cung cấp. Cổng thường dùng là 465 (SSL) để gửi và 993 (SSL) để nhận. Tên đăng
              nhập để trống nếu giống địa chỉ email. Mật khẩu là mật khẩu của hộp thư đó.
            </p>
            <Screenshot
              src="/huong-dan/23-smtp-rieng.png"
              alt="Thêm hộp thư SMTP riêng"
              caption="Hình 20. Thêm hộp thư đặt ở nhà cung cấp riêng và kiểm tra kết nối"
              w={2880}
              h={2500}
            />
            <Note>
              Riêng hộp thư Zoho: gói miễn phí (Forever Free) không hỗ trợ IMAP nên hệ thống không nhận
              được thư trả lời, dù gửi thư vẫn bình thường. Cần nâng cấp lên Zoho Mail Lite
              (~$1/user/tháng), rồi vào Zoho Settings → Mail Accounts → IMAP Access để bật. Nếu tài
              khoản bật xác minh 2 bước, dùng Application-Specific Password thay vì mật khẩu thường.
              Máy chủ Zoho: smtp.zoho.com cổng 465 (SSL), imap.zoho.com cổng 993 (SSL) — nếu tài khoản
              ở trung tâm dữ liệu khác (zoho.eu, zoho.in...), xem đúng tên máy chủ trong Zoho Settings →
              Mail Accounts → Server Configuration Details.
            </Note>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Sai tên đăng nhập hoặc mật khẩu</b>: nhập lại mật khẩu, hoặc thử tên đăng nhập là
                phần trước dấu @. Với Zoho, nếu SMTP kết nối được mà IMAP báo lỗi này thì khả năng cao
                gói Zoho đang là gói miễn phí (không hỗ trợ IMAP) — xem lưu ý Zoho ở trên.
              </li>
              <li>
                <b>Không tìm thấy máy chủ</b>: kiểm tra lại địa chỉ máy chủ, ví dụ thiếu chữ
                &quot;mail.&quot; ở đầu.
              </li>
              <li>
                <b>Hết thời gian chờ</b> hoặc <b>lỗi SSL/TLS</b>: đổi cổng gửi giữa 465 và 587.
              </li>
              <li>
                Không nhập máy chủ nhận (IMAP) thì vẫn gửi được, nhưng thư khách trả lời sẽ không về
                Hộp thư tập trung và chuỗi email nhắc không tự dừng.
              </li>
            </ul>
            <Note>
              Không nên dùng hộp thư của tên miền chính công ty để gửi chiến dịch chào hàng. Nếu bị
              đánh dấu thư rác, email thường ngày của cả công ty cũng bị ảnh hưởng. Nên mua thêm tên
              miền gần giống để làm hộp thư vệ tinh.
            </Note>

            <p className="font-semibold text-slate-900">Làm nóng hộp thư mới</p>
            <p>
              Hộp thư mới gửi ngay 30 email một ngày rất dễ bị Gmail và Outlook xếp vào thư rác. Vì
              vậy hộp thư mới được làm nóng: ngày đầu chỉ gửi 5 email, mỗi ngày sau tăng thêm 2, sau
              khoảng hai tuần mới đạt giới hạn đã đặt. Hệ thống tự áp dụng hạn mức này, không cần
              thao tác gì thêm.
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                Dòng chữ màu cam trên thẻ hộp thư cho biết đang ở ngày thứ mấy, hôm nay gửi tối đa
                bao nhiêu và còn bao nhiêu ngày nữa đạt đủ hạn mức.
              </li>
              <li>
                Bỏ chọn <b>Làm nóng</b> với hộp thư đã gửi đều đặn từ lâu, để dùng ngay đủ hạn mức.
              </li>
              <li>
                Bấm <b>Làm lại từ đầu</b> khi hộp thư từng bị xếp vào thư rác hoặc bị khóa và vừa
                được mở lại. Hạn mức quay về 5 email/ngày rồi tăng dần như hộp thư mới.
              </li>
              <li>
                Khi thêm hộp thư, ô <b>Làm nóng hộp thư mới</b> được chọn sẵn.
              </li>
            </ul>
            <Note>
              Làm nóng chỉ giới hạn email chiến dịch. Thư trả lời gửi từ Hộp thư tập trung vẫn đi
              ngay, nhưng được tính vào số đã gửi trong ngày.
            </Note>
            <Note>
              Với Gmail và Outlook, không dùng mật khẩu đăng nhập thông thường. Cần bật xác minh hai
              bước cho hộp thư rồi tạo App Password trong phần cài đặt bảo mật của tài khoản đó.
            </Note>
          </Section>

          <Section id="nguoi-dung" title="8. Người dùng (Admin)">
            <p>
              Chỉ Admin thấy mục này. Dùng để cấp tài khoản cho nhân viên, đổi vai trò, đặt lại mật
              khẩu và xóa tài khoản không còn dùng.
            </p>
            <Screenshot
              src="/huong-dan/20-nguoi-dung.png"
              alt="Danh sách người dùng"
              caption="Hình 21. Danh sách người dùng"
            />
            <p className="font-semibold text-slate-900">Thêm người dùng</p>
            <Steps
              items={[
                <>
                  Bấm <b>Thêm người dùng</b>.
                </>,
                'Nhập họ tên và email đăng nhập của nhân viên.',
                'Hệ thống tạo sẵn một mật khẩu tạm. Có thể bấm Tạo mới để lấy mật khẩu khác hoặc tự gõ.',
                'Chọn vai trò Vận hành hoặc Admin.',
                <>
                  Bấm <b>Tạo tài khoản</b>. Mật khẩu tạm hiện ở dòng thông báo màu xanh; gửi riêng
                  cho nhân viên qua kênh nội bộ.
                </>,
              ]}
            />
            <Screenshot
              src="/huong-dan/21-them-nguoi-dung.png"
              alt="Form thêm người dùng"
              caption="Hình 22. Form thêm người dùng"
            />
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <b>Đặt lại mật khẩu</b>: dùng khi nhân viên quên mật khẩu. Mật khẩu mới hiện ở dòng
                thông báo.
              </li>
              <li>
                <b>Xóa</b>: tài khoản bị xóa mất quyền truy cập ngay, kể cả khi đang mở trang.
              </li>
              <li>
                Không xóa được chính mình, và hệ thống luôn giữ lại ít nhất một Admin.
              </li>
            </ul>
          </Section>

          <Section id="huy-nhan" title="9. Chân email và hủy nhận">
            <p>
              Mỗi email chiến dịch tự gắn thêm phần chân ở cuối, gồm địa chỉ công ty và đường dẫn
              hủy nhận. Đây là yêu cầu của luật chống thư rác (CAN-SPAM của Mỹ, Nghị định 91/2020 của
              Việt Nam), đồng thời giúp email ít bị Gmail và Outlook xếp vào thư rác. Khách Buyer nhận
              chân email tiếng Anh, khách Supplier nhận tiếng Việt.
            </p>
            <p>
              Khi khách bấm đường dẫn hủy nhận, trang xác nhận hiện ra như hình dưới. Khách bấm nút
              thì được chuyển sang trạng thái Hủy nhận và mọi email nhắc còn lại cho khách đó dừng
              ngay. Gmail và Outlook cũng hiện sẵn nút Unsubscribe cạnh tên người gửi, bấm vào đó có
              tác dụng như nhau.
            </p>
            <Screenshot
              src="/huong-dan/22-huy-nhan.png"
              alt="Trang xác nhận hủy nhận"
              caption="Hình 23. Trang khách thấy khi bấm đường dẫn hủy nhận"
            />
            <Note>
              Khách đã hủy nhận không được chọn vào chiến dịch mới, và không thể gửi trả lời hay thư
              mời Sàn B2B cho khách đó từ Hộp thư tập trung.
            </Note>
          </Section>

          <Section id="cau-hoi" title="10. Câu hỏi thường gặp">
            <dl className="space-y-4">
              {[
                [
                  'Khách trả lời nhưng không thấy trong Hộp thư tập trung?',
                  'Hệ thống kiểm tra hộp thư định kỳ vài phút một lần nên có thể chậm một chút. Nếu sau 15 phút vẫn chưa thấy, xem mục Cảnh báo ở màn hình Tổng quan, có thể hộp thư đó đang lỗi kết nối.',
                ],
                [
                  'Vì sao chiến dịch đang chạy mà không thấy email đi?',
                  'Kiểm tra các điều sau: thời điểm hiện tại có nằm trong khung giờ gửi theo múi giờ của khách không (chỉ gửi thứ Hai đến thứ Sáu), các hộp thư đã chọn còn hạn mức trong ngày không (hộp thư mới đang làm nóng chỉ gửi được vài email mỗi ngày), hộp thư có đang bật không, và chiến dịch đã có khách hàng chưa. Mỗi hộp thư cũng phải nghỉ đủ khoảng nghỉ ngẫu nhiên giữa hai email, nên email đi rải rác chứ không đi cùng lúc.',
                ],
                [
                  'Có nên tăng giới hạn gửi lên cao hơn 30 email/ngày?',
                  'Không nên với hộp thư vệ tinh. Gửi nhiều từ một hộp thư dễ bị đánh dấu thư rác và ảnh hưởng uy tín tên miền. Muốn gửi nhiều hơn thì thêm hộp thư.',
                ],
                [
                  'Cột Bấm link ở danh sách chiến dịch tính thế nào?',
                  'Mỗi khách có một đường dẫn riêng tới sàn. Khi khách bấm, hệ thống ghi nhận rồi chuyển khách tới trang đích. Khách đã bấm link sẽ không nhận thêm email nhắc, và trong Danh bạ có nhãn Đã bấm link. Lượt bấm trong vòng 1 phút sau khi email được gửi không được tính, vì đó thường là phần mềm quét bảo mật của máy chủ thư chứ không phải người thật.',
                ],
                [
                  'Quên mật khẩu đăng nhập thì làm sao?',
                  'Liên hệ Admin. Admin vào mục Người dùng, bấm Đặt lại mật khẩu và gửi mật khẩu mới cho bạn. Đăng nhập xong nhớ đổi lại mật khẩu riêng.',
                ],
              ].map(([q, a]) => (
                <div key={q}>
                  <dt className="font-semibold text-slate-900">{q}</dt>
                  <dd className="mt-1 text-slate-600">{a}</dd>
                </div>
              ))}
            </dl>
          </Section>

          <div className="text-center text-xs text-slate-400">
            <Link href="/" className="hover:text-slate-600 hover:underline">
              Quay về Tổng quan
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
