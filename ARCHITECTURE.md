<div align="center">

# 🏛️ معماری شورای هوش مصنوعی

### سند معماری اکستنشن کروم «شورای هوش مصنوعی» — نسخه فعلی: **۱٫۱٫۰**

[🌐 English](#architecture-english) · [فارسی](#معماری-شورای-هوش-مصنوعی)

</div>

---

یک موضوع را به چند هوش مصنوعی می‌دهد، جواب‌ها را بین آن‌ها رد و بدل
می‌کند تا نقد کنند، و یک هوش مصنوعی جمع‌بندی نهایی را می‌نویسد.

این سند برای کسی نوشته شده که می‌خواهد کد را بفهمد، تغییر بدهد یا
ادامه‌اش بدهد؛ نه برای کاربر نهایی (راهنمای نصب و استفاده در
`README.md` است).

## اصول طراحی

- **بدون کلید API و بدون سرور.** اکستنشن با اکانت‌های لاگین‌کرده خود
  کاربر در سایت هوش مصنوعی‌ها کار می‌کند؛ هیچ درخواستی به سرور واسطه
  نمی‌رود و هیچ داده‌ای از مرورگر خارج نمی‌شود.
- **آفلاین در حد ممکن.** خروجی Word با کتابخانه باندل‌شده داخل خود
  اکستنشن ساخته می‌شود؛ هیچ CDN یا کتابخانه خارجی در زمان اجرا
  لود نمی‌شود.
- **اسکریپت کلاسیک، بدون ماژول و بدون ابزار بیلد برای خود اکستنشن.**
  همه فایل‌های `.js` به سبک کلاسیک نوشته شده‌اند و از طریق تگ
  `<script>` یا `importScripts` لود می‌شوند؛ متغیرهای سراسری مشترک
  (`AI_ADAPTERS`، `SCENARIOS`، `I18N`) بین آن‌ها رد و بدل می‌شود. فقط
  کتابخانه Word با esbuild باندل می‌شود (بخش «ساخت و انتشار»).
- **Node-safe برای تست.** همان فایل‌ها با `module.exports` در Node هم
  قابل لود شدن‌اند تا منطق خالص (آداپتورها، سناریوها، ترجمه، خروجی
  Word) بدون مرورگر تست شود؛ تست‌ها در `build/tests/` هستند.
- **نشانه‌ها بهترین تلاش‌اند (best-effort).** سایت هوش مصنوعی‌ها
  بدون اطلاع ظاهرشان را عوض می‌کنند؛ پس هر فیلد چند نشانه جایگزین
  دارد، یک fallback عمومی هم هست، و کاربر می‌تواند همه نشانه‌ها را
  از تنظیمات ببیند، تست کند و ویرایش کند.

## نمای کلی — سه بخش در حال اجرا

```mermaid
flowchart LR
    Panel[پنل کناری\nsidepanel.js] <-->|council:* پیام‌ها| BG[سرویس‌ورکر\nbackground.js]
    BG <-->|council:* پیام‌ها| CS[کانتنت‌اسکریپت\ncontent.js در تب هر سایت]
    CS <-->|DOM: تایپ، کلیک، خواندن جواب| Site[سایت هوش مصنوعی\nChatGPT / Claude / ...]
    Panel -->|ساخت فایل| Export[export.js + docx باندل‌شده]
```

| بخش | فایل‌های اصلی | کجا اجرا می‌شود |
|---|---|---|
| رابط کاربری | `sidepanel.html` ،`sidepanel.css` ،`sidepanel.js` | پنل کناری کروم (و پنجره شناور) |
| هماهنگ‌کننده | `background.js` | سرویس‌ورکر (MV3) |
| اجراکننده در سایت | `content.js` + `adapters.js` | داخل تب هر سایت هوش مصنوعی |
| داده و منطق مشترک | `adapters.js` ،`scenarios.js` ،`i18n.js` ،`export.js` | همه‌جا (کلاسیک + Node) |

**چرا سایت‌ها را نمی‌شود داخل اکستنشن جاسازی (iframe) کرد؟**
سایت هوش مصنوعی‌ها `iframe` را مسدود می‌کنند. به همین دلیل هر مدل در
یک **پنجره popup جدا** باز می‌شود و پنجره‌ها کنار هم (tiled) چیده
می‌شوند تا کاربر هم‌زمان آن‌ها را ببیند. مانیتور زنده در پنل، وضعیت
هر مدل را نشان می‌دهد.

## نقشه فایل‌ها

| فایل | نقش |
|---|---|
| `manifest.json` | مانیفست نسخه ۳؛ سرویس‌ورکر، پنل کناری، کانتنت‌اسکریپت‌ها (۱۰ سایت)، دسترسی‌ها (`tabs` ،`storage` ،`sidePanel` ،`scripting` ،`downloads` ،`alarms` ،`windows`)، آیکون‌ها |
| `background.js` | قلب اکستنشن: وضعیت مناظره، بررسی آماده‌بودن، اجرای دورها، رأی‌گیری، جمع‌بندی، مدیریت پنجره‌ها و تب‌ها، لاگ |
| `content.js` | اجرای دستور در صفحه سایت: پیدا کردن کادر ورودی، تایپ پرامپت، کلیک ارسال/توقف، انتظار برای تمام شدن جواب و خواندن آن |
| `adapters.js` | مشخصات ۱۰ سایت: آدرس، نشانه‌های ورودی، دکمه ارسال/توقف، جواب، وضعیت لاگین و متن‌های خطا — هر فیلد چند نشانه جایگزین دارد |
| `scenarios.js` | ۴ سناریوی آماده + سناریوی سفارشی؛ ساخت متن پرامپت دور اول، دورهای پاسخ و جمع‌بندی؛ استخراج ردیف‌های جدول حقیقت‌یابی |
| `i18n.js` | همه رشته‌های رابط کاربری به فارسی و انگلیسی + توابع ترجمه و قالب‌بندی عدد |
| `sidepanel.html` / `sidepanel.css` / `sidepanel.js` | فرم اصلی (سوال، سناریو، انتخاب مدل‌ها، جمع‌بندی‌کننده)، منو و مودال‌ها (سناریوها، آداپتورها، خروجی، لاگ، درباره)، مانیتور زنده، دانلود Word/چاپ/لاگ |
| `export.js` | ساخت فایل Word (`.docx`) و HTML چاپ از مناظره تمام‌شده؛ فارسی RTL با فونت B Nazanin، انگلیسی LTR با Calibri |
| `print.html` / `print.js` | نمای چاپ؛ مناظره آخر را از `storage` می‌خواند و همان HTML چاپی `export.js` را نشان می‌دهد |
| `vendor/docx.bundle.js` | کتابخانه متن‌باز `docx` باندل‌شده با esbuild؛ در پنل به صورت `window.docxLib` در دسترس است |
| `_locales/fa/messages.json` ،`_locales/en/messages.json` | نام و توضیح اکستنشن برای کروم (مانیفست از `__MSG_appName__` استفاده می‌کند)؛ رشته‌های پنل در `i18n.js` هستند، نه این‌جا |
| `icons/` | آیکون‌های ۱۶، ۴۸ و ۱۲۸ پیکسل |
| `screenshots/` | اسکرین‌شات‌های نمایشی برای README و فروشگاه Edge |
| `docs/` | سیاست حریم خصوصی فارسی و انگلیسی (برای ثبت در فروشگاه Edge) |
| `build/` | `package.json` و `bundle-entry.js` برای ساخت باندل `docx`؛ `build/tests/` تست‌های Node |

## جریان یک مناظره

۱. **شروع بررسی آماده‌بودن** — پنل `council:start` می‌فرستد.
سرویس‌ورکر برای هر مدل انتخاب‌شده یک تب/پنجره باز می‌کند (اگر باز
نیست) و از کانتنت‌اسکریپت `council:readiness` می‌خواهد: تب باز است؟
لاگین کرده؟ کادر ورودی پیدا و فعال است؟ بنر خطا یا سقف مصرف هست؟
نتیجه به صورت چک‌لیست سبز/قرمز در پنل نشان داده می‌شود؛ مناظره فقط
وقتی شروع می‌شود که همه سبز باشند یا کاربر «شروع با مدل‌های آماده»
را بزند.
۲. **شروع مناظره (`council:begin`)** — لیست دورها ساخته می‌شود:
یک دور اول (جواب مستقل هر مدل) + `N` دور پاسخ (پیش‌فرض هر سناریو،
قابل تغییر در هر اجرا بین ۱ تا ۳). در دور پاسخ، هر مدل جواب خودش و
جواب بقیه را می‌گیرد و نقد/اصلاح می‌کند.
۳. **اجرای هر دور** — سرویس‌ورکر پرامپت را می‌سازد
(`scenarios.js`) و با `council:send` به کانتنت‌اسکریپت هر مدل
می‌دهد؛ کانتنت‌اسکریپت متن را در کادر می‌نویسد، ارسال را می‌زند،
منتظر تمام شدن جواب می‌ماند و متن نهایی را با `council:answer`
برمی‌گرداند. پیشرفت (تعداد کاراکتر) با `council:progress` زنده
به پنل می‌رسد. مدلی که خطا بدهد `error` می‌شود و از دورهای بعد
حذف می‌شود، مگر این‌که «دوباره تلاش کن» زده شود.
۴. **جمع‌بندی** — اگر جمع‌بندی‌کننده `auto` باشد، اول رأی‌گیری
می‌شود: جواب‌های دور آخر با شماره (بدون نام) به همه شرکت‌کننده‌ها
داده می‌شود و هر کدام شماره بهترین جواب را برمی‌گرداند؛ برنده
جمع‌بندی‌کننده می‌شود. اگر رأی‌گیری به نتیجه نرسد، جمع‌بندی‌کننده
پیش‌فرض از تنظیمات استفاده می‌شود. جمع‌بندی‌کننده می‌تواند مدلی
**بیرون از مناظره** هم باشد؛ متن کامل مناظره به صورت تکه‌های ۳۰۰۰
کاراکتری به آن داده می‌شود.
۵. **پایان** — مناظره تمام‌شده با کلید `lastDebate` در
`storage` ذخیره می‌شود تا دانلود Word، چاپ و «دانلود گزارش خطا»
بعد از بسته شدن پنل هم در دسترس باشند.

```mermaid
flowchart TD
    A[سوال + سناریو + مدل‌ها] --> B[بررسی آماده‌بودن]
    B -->|همه سبز یا شروع با آماده‌ها| C[دور اول: جواب مستقل]
    C --> D[دورهای پاسخ: نقد جواب بقیه]
    D --> E{جمع‌بندی‌کننده auto؟}
    E -->|بله| F[رأی‌گیری بین شرکت‌کننده‌ها]
    E -->|خیر| G[جمع‌بندی با مدل انتخاب‌شده]
    F --> G
    G --> H[ذخیره lastDebate]
    H --> I[دانلود Word / چاپ / لاگ]
```

## پروتکل پیام‌ها

همه پیام‌ها با پیشوند `council:` هستند.

### پنل ←→ سرویس‌ورکر (`chrome.runtime.sendMessage`)

| پیام | جهت | کار |
|---|---|---|
| `council:getState` / `council:getSettings` / `council:getScenarios` / `council:getAdapters` | پنل ← ورکر | خواندن وضعیت، تنظیمات، سناریوها و آداپتورها (با overrideهای کاربر) |
| `council:saveSettings` / `council:saveScenarios` / `council:resetScenarios` | پنل → ورکر | ذخیره تنظیمات و سناریوها |
| `council:saveAdapterOverrides` / `council:resetAdapterOverrides` | پنل → ورکر | ذخیره/بازنشانی نشانه‌های ویرایش‌شده کاربر |
| `council:testSelectors` | پنل → ورکر | تست نشانه‌های یک مدل روی تب باز آن |
| `council:start` / `council:recheck` / `council:begin` | پنل → ورکر | بررسی آماده‌بودن، بررسی دوباره، شروع مناظره |
| `council:stop` / `council:retry` / `council:skip` / `council:forceDone` | پنل → ورکر | توقف مناظره؛ تلاش دوباره، رد شدن یا اجباری تمام‌شده برای یک مدل |
| `council:retrySynthesis` | پنل → ورکر | تلاش دوباره برای جمع‌بندی |
| `council:resume` | پنل → ورکر | ادامه مناظره نیمه‌کاره از دوری که متوقف شده (بخش «قابلیت‌های ۰٫۲٫۸») |
| `council:pauseDebate` / `council:resumeDebate` | پنل → ورکر | توقف دستی / ادامه مناظره در حال اجرا (بخش «قابلیت‌های ۱٫۰٫۰») |
| `council:rerun` | پنل → ورکر | اجرای دوباره با همان سوال و سناریو و مدل‌های انتخاب‌شده (بخش «قابلیت‌های ۱٫۰٫۰») |
| `council:getPresets` / `council:savePreset` / `council:deletePreset` | پنل → ورکر | خواندن / ذخیره / حذف پیش‌تنظیم‌ها؛ پیش‌تنظیم‌های آماده حذف نمی‌شوند (بخش «قابلیت‌های ۱٫۰٫۰») |
| `council:exportBackup` / `council:importBackup` | پنل → ورکر | خروجی / ورودی کامل پشتیبان (تنظیمات، سناریوها، نشانه‌ها، پیش‌تنظیم‌ها، تاریخچه) (بخش «قابلیت‌های ۱٫۰٫۰») |
| `council:editAnswer` | پنل → ورکر | ویرایش دستی جواب یک مدل در دور جاری (بخش «قابلیت‌های ۱٫۱٫۰») |
| `council:excludeFromSynthesis` | پنل → ورکر | حذف / برگرداندن یک مدل از رونوشت جمع‌بندی (بخش «قابلیت‌های ۱٫۱٫۰») |
| `council:getHistory` / `council:deleteHistory` | پنل → ورکر | خواندن تاریخچه مناظره‌ها / حذف یک مورد یا همه |
| `council:testAllAdapters` | پنل → ورکر | تست سلامت هر ۱۱ مدل، با پیشرفت مدل‌به‌مدل |
| `council:autoFixAdapter` | پنل → ورکر | اصلاح خودکار نشانه‌های یک مدل با کشف روی صفحه زنده |
| `council:reset` | پنل → ورکر | «موضوع جدید»: پاک کردن وضعیت و بستن تب‌های مناظره |
| `council:closeWindows` | پنل → ورکر | بستن پنجره‌های مدل‌ها |
| `council:popout` / `council:closeFloating` | پنل → ورکر | باز کردن پنجره شناور / بستن آن (بخش «پنجره شناور») |
| `council:state` | ورکر → پنل (broadcast) | پخش وضعیت جدید به همه نمونه‌های پنل (پنل کناری و پنجره شناور هم‌زمان به‌روز می‌شوند) |
| `council:healthProgress` | ورکر → پنل | پیشرفت تست سلامت: نتیجه هر مدل به محض آماده شدن |
| `council:answer` / `council:progress` | کانتنت → ورکر | جواب نهایی یک کار / پیشرفت تایپ جواب |

### سرویس‌ورکر ←→ کانتنت‌اسکریپت (`chrome.tabs.sendMessage`)

| پیام | کار |
|---|---|
| `council:ping` | آیا کانتنت‌اسکریپت زنده است و کدام آداپتور را تشخیص داده؟ |
| `council:readiness` | لاگین؟ ورودی پیدا/فعال؟ خطا؟ |
| `council:send` | تایپ پرامپت، ارسال، انتظار برای جواب (`{ text, jobId, timeoutMs }`) |
| `council:clearInput` | خالی کردن کادر ورودی پیش از پرامپت جدید (best-effort؛ هرگز جلوی ارسال را نمی‌گیرد) |
| `council:getText` | خواندن جواب فعلی (برای «اجباری تمام‌شده») |
| `council:testSelectors` | گزارش این‌که هر نشانه روی صفحه پیدا شد یا نه |
| `council:discoverSelectors` | کشف نشانه‌ها روی صفحه زنده با سعی و خطا (برای اصلاح خودکار؛ بخش «قابلیت‌های ۰٫۲٫۸») |
| `council:abort` | توقف انتظار برای جواب |

## وضعیت و ذخیره‌سازی

وضعیت مناظره در حافظه سرویس‌ورکر (`state`) و هم‌زمان در
`chrome.storage.local` نگه داشته می‌شود، چون کروم ممکن است
سرویس‌ورکر را وسط مناظره متوقف کند. هر جهش وضعیت ذخیره می‌شود
(`saveNow`) و کارهای در حال اجرا در `state.pendingJobs` ثبت می‌شوند
تا بعد از راه‌اندازی دوباره ورکر هم قابل پیگیری باشند. «موضوع جدید»
شمارنده `debateEpoch` را زیاد می‌کند تا کارهای قدیمیِ در حال اجرا
به وضعیت تازه ننویسند. موقع مناظره، یک آلارم یک‌دقیقه‌ای
(`council-keepalive`) ورکر را بیدار نگه می‌دارد.

| کلید `storage.local` | محتوا |
|---|---|
| `councilState` | وضعیت کامل مناظره (`newState` در `background.js`: سوال، سناریو، شرکت‌کننده‌ها، دورها، جواب‌ها، وضعیت هر مدل، لاگ، خطا، زمان شروع/پایان) |
| `councilSettings` | تنظیمات: زبان رابط کاربری، زبان گزارش، جمع‌بندی‌کننده پیش‌فرض، اندازه تکه‌های متن، دستورالعمل خروجی، فونت گزارش، اعلان پایان مناظره (`notifyOnDone`)، طول جواب (`answerLength`: ‏`short` / ‏`medium` / ‏`long`)، جدول مقایسه در جمع‌بندی (`comparisonTable`، پیش‌فرض روشن)، تلاش دوباره خودکار (`autoRetry`، پیش‌فرض خاموش)، کمترین طول جواب (`minAnswerChars`، پیش‌فرض ۳۰) |
| `scenarios` | رکوردهای سناریو (پیش‌فرض + سفارشی + ویرایش‌های کاربر) |
| `adapterOverrides` | نشانه‌های ویرایش‌شده کاربر برای هر سایت |
| `lastDebate` | مناظره تمام‌شده آخر، برای Word و چاپ |
| `debateHistory` | تاریخچه مناظره‌ها: تا ۱۰ مناظره آخر، جدیدترین اول؛ هر رکورد `{ id, debate, savedAt }` که `debate` شکل کوتاه‌شده وضعیت تمام‌شده است (بدون تب/پنجره/کارهای در حال اجرا، لاگ تا ۱۰۰ خط) |
| `councilPresets` | پیش‌تنظیم‌های سفارشی کاربر (آرایه؛ پیش‌تنظیم‌های آماده در کد هستند و ذخیره نمی‌شوند) |
| `council:floatingWindowId` | شناسه پنجره شناور، اگر باز باشد |

شکل وضعیت (`newState`): `id` (شناسه یکتای مناظره، برای
تاریخچه)، `status` (`idle` و مراحل مناظره)،
`question` ،`scenarioId` ،`participantIds` ،`synthesizer`
(`auto` یا شناسه مدل)، `roundsOverride` ،`debateLang` ،`tabs` و
`windows` (شناسه تب/پنجره هر مدل)، `readiness` ،`excludedFromSynthesis` (مدل‌های حذف‌شده از رونوشت جمع‌بندی) ،`paused` (توقف دستی؛ حلقه اجرا بین دورها و پیش از جمع‌بندی منتظر می‌ماند) ،`phases` ،
`currentPhase` ،`answers` ،`aiStatus` (به‌ازای هر مدل:
`waiting` / `typing` / `done` / `error` / `skipped` / `dropped`)،
`aiChars` ،`synthesis` ،`transcript` ،`pendingJobs` ،`log`
(حداکثر ۵۰۰ رکورد)، `error` ،`startedAt` ،`finishedAt`.

## آداپتورها و نشانه‌ها

هر آداپتور در `adapters.js` یک رکورد است:

```js
{
  id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com',
  url: 'https://chatgpt.com/', newChatUrl: 'https://chatgpt.com/',
  input: ['#prompt-textarea', 'textarea[data-id="root"]', /* ... */],
  sendButton: ['button[data-testid="send-button"]', /* ... */],
  stopButton: [/* ... */],
  answerItem: [/* ... */], answerContainer: [/* ... */],
  loginOut: [/* ... */], loginText: [/* ... */], errorTexts: [/* ... */]
}
```

- هر فیلد **چند نشانه** دارد که به ترتیب امتحان می‌شوند.
- اگر هیچ نشانه‌ای نخورد، fallback عمومی وارد می‌شود: بزرگ‌ترین
  `contenteditable` / `textarea` صفحه به عنوان ورودی، و آخرین بلوک
  متنی بزرگ به عنوان جواب.
- تشخیص سایت از روی hostname با `getAdapterForHost` انجام می‌شود؛
  `content.js` در لود صفحه آداپتور را انتخاب می‌کند و overrideهای
  کاربر را از `storage` می‌گیرد (و با تغییر `storage` به‌روز می‌شود).

**اضافه کردن یک هوش مصنوعی جدید:**
۱. یک رکورد به `AI_ADAPTERS` در `adapters.js` اضافه کنید؛
۲. دامنه آن را به `matches` و `host_permissions` در `manifest.json`
اضافه کنید؛
۳. نشانه‌ها را با «تست نشانه‌ها» در تنظیمات، روی تب باز سایت تست کنید؛
۴. تست `build/tests/test-adapters.js` را اجرا کنید.

**وقتی سایتی ظاهرش را عوض می‌کند:** اول از منوی «هوش مصنوعی‌ها و
نشانه‌ها» نشانه‌ها را تست کنید؛ تغییر کوچک از تنظیمات درست می‌شود.
بازطراحی کامل سایت نیاز به آپدیت `adapters.js` دارد.

## سناریوها

رکورد سناریو داده خالص (JSON) است تا کاربر بتواند آن را ویرایش،
ذخیره و به صورت JSON خروجی/ورودی بگیرد. فیلدهای متنی فارسی‌اند و
نسخه انگلیسی در زیروبژه `en` می‌آید (اگر نباشد، فارسی استفاده می‌شود).

| فیلد | معنی |
|---|---|
| `name` ،`description` | نام و توضیح |
| `defaultRespondRounds` | تعداد پیش‌فرض دورهای پاسخ (۱ تا ۳) |
| `anonymous` | در نقدها اسم مدل‌ها دیده نشود |
| `outputFormat` | قالب خروجی جمع‌بندی |
| `openingTemplate` | دستور دور اول |
| `respondTemplates.first` / `.rest` | دستور دور پاسخ — دور اول / دورهای بعد |
| `synthesisTemplate` | دستور جمع‌بندی |

جایگاه‌ها در قالب‌ها: `{question}` سوال، `{own}` جواب خود مدل،
`{others}` جواب بقیه (با نام یا برچسب ناشناس)، `{transcript}` متن
کامل مناظره برای جمع‌بندی‌کننده. مدل دورها: یک دور اول + `N` دور
پاسخ؛ دور پاسخ اول از `respondTemplates.first` و بقیه از
`respondTemplates.rest` استفاده می‌کنند. تعداد دور هر اجرا را
می‌شود بدون تغییر سناریوی ذخیره‌شده عوض کرد.

**دستورالعمل خروجی** (`DEFAULT_OUTPUT_INSTRUCTIONS` در
`scenarios.js`) به همه پرامپت‌های محتوایی اضافه می‌شود (دور اول،
دورهای پاسخ، جمع‌بندی — نه رأی‌گیری): فارسی خوانا وقتی کلمه
انگلیسی داخل جمله فارسی می‌آید، جواب کوتاه و متن ساده بدون جدول و
قالب‌بندی، تا جواب در مدل دیگر قابل کپی باشد. کاربر می‌تواند آن را
در تنظیمات برای هر زبان عوض کند یا خالی بگذارد (خالی = چیزی اضافه
نشود).

## خروجی Word و چاپ

- `export.js` با کتابخانه `docx` فایل `.docx` می‌سازد: سوال، جواب
  هر مدل دور به دور با نام نویسنده، «مسیر رسیدن به نتیجه»،
  جمع‌بندی نهایی با نام نویسنده‌اش، و پیوست. سناریوی حقیقت‌یابی
  جدول ادعاها (درست/غلط/نامشخص + منبع) هم دارد.
- **دو زبانه:** گزارش فارسی RTL با فونت B Nazanin (قابل تغییر در
  تنظیمات) و گزارش انگلیسی LTR با Calibri است. عبارت‌های لاتین
  داخل متن فارسی به صورت run جداگانه LTR با زبان proofing برابر
  `en-US` نوشته می‌شوند و runهای فارسی `fa-IR` هستند تا غلط‌یاب
  Word هر بخش را به زبان درست چک کند؛ هیچ کاراکتر کنترل جهت
  (U+2066/U+2069) وارد متن نمی‌شود.
- `print.html` / `print.js` همان گزارش را به صورت صفحه چاپی
  نشان می‌دهند؛ `print.html` در `web_accessible_resources`
  مانیفست آمده تا در یک تب باز شود.

## چندزبانگی

همه رشته‌های رابط کاربری در `i18n.js` با کلید پایدار و دو مقدار
`fa` و `en` تعریف شده‌اند (`I18N.t(lang, key, vars)`)؛ اگر کلیدی
در زبانی نباشد، فارسی برمی‌گردد و اگر در هیچ‌کدام نباشد، خود کلید
نشان داده می‌شود (هرگز کرش نمی‌کند). پنل با `data-i18n` و
`data-i18n-aria` متن‌ها را اعمال می‌کند؛ زبان رابط کاربری از منو
عوض می‌شود و `document.lang/dir` هم عوض می‌شود (RTL/LTR).
**افزودن یک رشته:** کلید را به هر دو زبان در `i18n.js` اضافه
کنید و در HTML از `data-i18n` استفاده کنید.

## پنجره شناور (۰٫۲٫۷)

پنل کناری را می‌شود با دکمه «پنجره شناور» (در منو و در گوشه بالای
فرم اصلی، کنار دکمه منو) به یک پنجره popup جدا تبدیل کرد. فقط
**یک** پنجره پنل می‌تواند باز باشد:

- شناور کردن، پنل کناری را می‌بندد (`window.close()` در
  `sidepanel.js` بعد از `council:popout` موفق)؛
- باز کردن پنل کناری وقتی پنجره شناور باز است، پنجره شناور را
  می‌بندد (`council:closeFloating` در شروع `init` پنل)؛
- پنجره شناور با آدرس `sidepanel.html?floating=1` باز می‌شود و
  پنل با کلاس `floating-mode` روی `body` هر دو دکمه شناور را
  پنهان می‌کند تا پنجره تکراری ساخته نشود؛
- سرویس‌ورکر شناسه پنجره شناور را در
  `council:floatingWindowId` نگه می‌دارد تا بعد از راه‌اندازی
  دوباره ورکر هم یادش بماند؛ شناسه کهنه (پنجره‌ای که کاربر با
  دکمه × بسته) فراموش می‌شود.

## قابلیت‌های ۰٫۲٫۸

### تاریخچه مناظره‌ها

هر مناظره تمام‌شده (موفق یا با خطا) با شناسه یکتایش در
`debateHistory` ذخیره می‌شود؛ تا ۱۰ مورد آخر، جدیدترین اول
(`trimDebateForHistory` در `background.js` نسخه کوتاه‌شده
وضعیت را می‌سازد؛ ذخیره دوباره همان شناسه — مثلاً بعد از
«تلاش دوباره برای جمع‌بندی» — رکورد را جایگزین می‌کند نه
تکراری). از منوی «تاریخچه مناظره‌ها» می‌شود هر مورد را
**مشاهده** کرد (فقط‌خواندنی: پنل همان مناظره را نشان می‌دهد و
دکمه‌های زنده غیرفعال می‌مانند؛ «بازگشت» وضعیت جاری را
برمی‌گرداند)، دوباره **Word** گرفت یا **حذف** کرد؛ «پاک کردن
همه» کل تاریخچه را خالی می‌کند. «موضوع جدید» تاریخچه را پاک
نمی‌کند.

### اعلان پایان مناظره

وقتی مناظره تمام می‌شود (موفق یا با خطا)، اگر تنظیم
`notifyOnDone` روشن باشد (پیش‌فرض: روشن؛ در «تنظیمات
خروجی»)، یک نوتیف کروم (`chrome.notifications`، شناسه
`council-done`) با نام سوال می‌آید؛ کلیک روی آن پنل را جلو
می‌آورد. مجوز `notifications` در `manifest.json` برای همین
است و در سیاست حریم خصوصی توضیح داده شده.

### تست سلامت همه مدل‌ها

دکمه «تست همه مدل‌ها» در منوی «سلامت مدل‌ها» هر ۱۱ مدل را
یکی‌یکی چک می‌کند (`council:testAllAdapters`): برای هر سایت
اول دنبال تب باز همان سایت می‌گردد (`findTabForHost`) و اگر
نبود یک تب پس‌زمینه باز می‌کند (`openAdapterTab`) که بعداً هم
باز می‌ماند؛ بعد `probeAdapter` همان بررسی آماده‌بودن را روی
آن تب اجرا می‌کند. نتیجه هر مدل به محض آماده شدن با
`council:healthProgress` به پنل می‌رسد و جدول همان‌جا به‌روز
می‌شود. کنار هر مدل ناموفق، دکمه «اصلاح خودکار» هست.

### ادامه مناظره نیمه‌کاره

وضعیت مناظره در `storage` ذخیره می‌شود، پس اگر کروم وسط
مناظره بسته شود یا سرویس‌ورکر دوباره راه بیفتد، وضعیت
`running`/`error` با دورها و جواب‌هایش می‌ماند. پنل وقتی
پخش زنده وضعیت بیش از ۶۰ ثانیه ساکت مانده باشد (یعنی مناظره
واقعاً در حال اجرا نیست)، بنر «ادامه مناظره نیمه‌کاره» را
نشان می‌دهد. `council:resume` پنجره مدل‌هایی که تبشان از بین
رفته را دوباره باز می‌کند، آماده‌بودن را دوباره چک می‌کند
(کمتر از ۲ مدل آماده → خطا) و `runDebate({ resume: true })`
را از دور فعلی ادامه می‌دهد؛ مدل‌هایی که در این دور جواب
تمام‌شده دارند دوباره پرسیده نمی‌شوند (`runPhase` جواب‌های
`done` را رد می‌کند؛ جواب‌های خطادار دوباره امتحان می‌شوند).
پرچم `debateRunning` در حافظه ورکر جلوی دو اجرای هم‌زمان را
می‌گیرد؛ چون بعد از راه‌اندازی دوباره ورکر این پرچم `false`
است، ادامه بعد از ری‌استارت ممکن می‌شود.

### اصلاح خودکار نشانه‌ها

وقتی سایت یک مدل ظاهرش را عوض کرده و تست نشانه‌ها ناموفق
می‌شود، دکمه «اصلاح خودکار» (در «هوش مصنوعی‌ها و نشانه‌ها»
و کنار هر مدل ناموفق در تست سلامت) روی صفحه زنده همان سایت
دنبال نشانه‌های لازم می‌گردد (`council:autoFixAdapter` در
سرویس‌ورکر → `council:discoverSelectors` در `content.js`):

- **کادر پیام:** کاندیداهای قابل ویرایشِ دیده‌شونده
  امتیاز می‌گیرند — پایین صفحه بودن، متن راهنما
  (`placeholder`/`aria-label` با واژه‌هایی مثل message یا
  سوال)، اندازه، و نوع `textarea`. بهترین کاندید با
  `selectorFor` به یک نشانه پایدار تبدیل می‌شود (به ترتیب:
  `data-testid` ،`aria-label` ،`id` یکتا، کلاس یکتای
  غیرتصادفی، ساختار جد والد).
- **دکمه ارسال:** دکمه‌های داخل فرم کادر پیام (یا نزدیک‌ترین
  ظرف آن) که برچسبشان به «ارسال/send» می‌خورد یا
  `type=submit` هستند.
- **پیام‌های جواب:** اول پیام‌های دستیار با نقش
  (`data-message-author-role="assistant"`) و بعد آخرین بلوک
  متنی بزرگ در `<main>`؛ ظرف گفت‌وگو `main` است.
- **دکمه توقف و نشانه‌های ورود هرگز حدس زده نمی‌شوند:**
  دکمه توقف فقط موقع تولید جواب وجود دارد و از صفحه بی‌کار
  نمی‌شود کشفش کرد؛ اگر کاربر لاگین نکرده باشد، اصلاح
  خودکار اصلاً شروع نمی‌شود و می‌گوید اول وارد حساب شوید
  (`err.notLoggedIn`).

نشانه‌های پیدا‌شده **اول** لیست نشانه‌های ذخیره‌شده قرار
می‌گیرند و نشانه‌های قبلی به‌عنوان جایگزین می‌مانند؛ بعد یک
تست تازه (`council:testSelectors`) تأیید می‌کند که کادر پیام
و دکمه ارسال حالا پیدا می‌شوند (`verified`). کشف با
`discoverSelectors` و `selectorFor` در `content.js` و تست
آن در `tests/test-v028.js` است.

### کپی رونوشت و دانلود JSON

در بخش نتیجه، «کپی رونوشت» همان متن گزارش Word را به‌صورت
متن ساده در کلیپ‌بورد می‌گذارد (`buildTranscriptText` در
`export.js`؛ با بازگشت به `execCommand` وقتی API کلیپ‌بورد
در دسترس نیست) و «دانلود JSON» وضعیت مناظره بدون
تب/پنجره/کارهای در حال اجرا را می‌گیرد
(`trimDebateForDownload`). هر دو روی مناظره جاری و روی
مناظره‌ای که از تاریخچه مشاهده می‌شود کار می‌کنند.

## قابلیت‌های ۱٫۰٫۰

### پیش‌تنظیم‌های آماده

چهار ترکیب آماده در `BUILTIN_PRESETS` (`background.js`): تصمیم فنی (نقد؛ ChatGPT، Claude، Gemini)، بررسی ادعا (حقیقت‌یابی؛ Perplexity، ChatGPT، Gemini؛ جمع‌بندی‌کننده Perplexity)، ایده‌یابی سریع (بارش افکار؛ ChatGPT، Gemini)، تحلیل عمیق (Claude، ChatGPT، DeepSeek). هر پیش‌تنظیم سناریو، شرکت‌کننده‌ها، جمع‌بندی‌کننده و دورهای پاسخ را دارد — سوال هیچ‌وقت جزو پیش‌تنظیم نیست. پیش‌تنظیم‌های سفارشی کاربر در `councilPresets` ذخیره می‌شوند (`validatePreset` سناریو، تعداد مدل‌ها، جمع‌بندی‌کننده و دورها را چک می‌کند)؛ پیش‌تنظیم آماده را نمی‌توان حذف کرد. اعمال پیش‌تنظیم فقط فرم پنل را پر می‌کند؛ مناظره با دکمه شروع معمولی آغاز می‌شود.

### اجرای دوباره با مدل‌های دیگر

`council:rerun` (تابع `rerunDebate`): کارهای در حال اجرا را لغو و تب‌ها را می‌بندد و وضعیت تازه‌ای می‌سازد که سوال، سناریو، دورها، جمع‌بندی‌کننده و مدل‌های انتخاب‌شده را نگه می‌دارد — بدون پیش‌بررسی خودکار؛ پنل به فرم تنظیمات برمی‌گردد تا کاربر مدل‌ها را عوض کند و دوباره «شروع بررسی آماده‌بودن» را بزند. اگر مناظره تمام‌شده باشد، مثل «موضوع جدید» اول تایید می‌خواهد (`resetNeedsConfirm`).

### توقف دستی

`state.paused` در `newState`؛ دکمه «توقف موقت» در مانیتور زنده (`council:pauseDebate`) آن را روشن می‌کند و حلقه `runDebate` پیش از هر دور و پیش از جمع‌بندی در `waitWhilePaused` منتظر می‌ماند. «ادامه» (`council:resumeDebate`) با `releasePause` منتظر را آزاد می‌کند؛ «توقف» و «موضوع جدید» هم همان آزادسازی را می‌کنند تا مناظره متوقف‌شده هیچ‌وقت حلقه را قفل نکند. بعد از راه‌اندازی دوباره ورکر، ادامه مناظره نیمه‌کاره `paused` را صفر می‌کند.

### کنترل طول جواب

تنظیم `answerLength` (`short` / `medium` / `long`؛ پیش‌فرض `medium`) در «تنظیمات خروجی». `currentOutputInstruction` در `background.js` دستور طول (`lengthInstructionFor` در `scenarios.js`) را بعد از دستورالعمل خروجی به پرامپت‌های محتوا (دور اول، پاسخ، جمع‌بندی) اضافه می‌کند؛ `medium` چیزی اضافه نمی‌کند و رفتار قبلی عوض نمی‌شود.

### پشتیبان‌گیری کامل

`council:exportBackup` یک فایل JSON (`{ version: 1, app, exportedAt, data }`) می‌سازد با پنج بخش: `settings`، `scenarios`، `adapterOverrides`، `presets` (سفارشی)، `history`. `council:importBackup` شکل فایل را اعتبارسنجی می‌کند: تنظیمات فقط کلیدهای شناخته‌شده را می‌پذیرد (کلید ناشناخته حذف می‌شود)، سناریوها با `validateScenario` و پیش‌تنظیم‌ها با `validatePreset` چک می‌شوند، نشانه‌ها فقط برای مدل‌های موجود نگه داشته می‌شوند و تاریخچه به ۱۰ مورد بریده می‌شود. فایل نامعتبر با `err.backup.invalid` رد می‌شود و چیزی روی تنظیمات فعلی نوشته نمی‌شود.

### خروجی Markdown

`buildMarkdown` در `export.js` همان محتوای رونوشت را به Markdown می‌نویسد: تیتر `#`، دورها `##`، مدل‌ها `###`، جدول ادعاها با خط جداکننده `| --- |` و جمع‌بندی با `**جمع‌بندی‌کننده:**`. دکمه «دانلود Markdown» در بخش نتیجه فایل `monazere-YYYY-MM-DD.md` می‌سازد.

### برآورد مصرف پیش از شروع

`estimateDebate` در `scenarios.js` (تابع خالص، قابل تست): قالب‌های پرامپت را با سوال واقعی اندازه می‌گیرد؛ جواب‌هایی که هنوز وجود ندارند با فرض طول جواب (`LENGTH_ANSWER_CHARS`: کوتاه ۵۰۰، متوسط ۱۵۰۰، مفصل ۳۵۰۰ نویسه) و رونوشت جمع‌بندی از همان فرض‌ها برآورد می‌شود؛ رأی‌گیری (فقط وقتی جمع‌بندی‌کننده خودکار است) هر جواب دور آخر را ۱۵۰۰ نویسه حساب می‌کند. خروجی `{ chars, messages, perModel, synthChars, synthMessages }`. پنل (`updateEstimate` در `sidepanel.js`) آن را زیر فرم نشان می‌دهد و با هر تغییر فرم به‌روز می‌شود؛ وقتی مناظره شروع شده یا سوال خالی است، پنهان می‌شود. برآورد تخمینی است، نه تضمین.

### Kimi — یازدهمین مدل

رکورد `kimi` در `adapters.js` (`kimi.com`، ‏`https://www.kimi.com/`) و میزبان آن در `manifest.json` (هم `content_scripts.matches` و هم `host_permissions`). نشانه‌هایش فعلاً عمومی و آزمایشی‌اند (کادر پیام `textarea`، دکمه ارسال `button[type="submit"]` و مانند آن) و تست زنده نشده‌اند؛ مسیر درست‌کردنشان دکمه «اصلاح خودکار» در تنظیمات مدل است که نشانه‌های واقعی را روی صفحه زنده کشف می‌کند. سیاست حریم خصوصی فهرست سایت‌ها را ۱۱ موردی کرده است.

## قابلیت‌های ۱٫۱٫۰

### گزارش HTML مستقل

`buildHtmlReport` در `export.js`: همان محتوای گزارش Word و چاپ، به‌صورت یک فایل HTML تکی و خودکفا (CSS داخلی، بدون هیچ ارجاع خارجی) — برای فرستادن به همکارهایی که Word ندارند؛ در هر مرورگری باز می‌شود. دکمه «دانلود HTML» در بخش نتیجه و در هر کارت تاریخچه هست (`downloadHtml` در `sidepanel.js`، فایل `monazere-YYYY-MM-DD.html`).

### ویرایش دستی جواب

دکمه «ویرایش جواب» در کارت مانیتور هر مدل (`council:editAnswer`): متن جواب دور جاری را با یک ویرایشگر درون‌خطی عوض می‌کند؛ پیش‌نویس ویرایش در حافظه پنل می‌ماند تا بازپخش وضعیت (broadcast) آن را نخورد. رکورد جواب پرچم `edited` می‌گیرد و در گزارش‌ها با پسوند «ویرایش‌شده» مشخص می‌شود. اگر جواب خطادار را با دست درست کنید، وضعیتش `done` می‌شود — چون متن را کاربر داده است. ویرایش پیش از جمع‌بندی روی جمع‌بندی اثر می‌گذارد؛ بعد از آن فقط گزارش‌ها (Word، Markdown، HTML، رونوشت) به‌روز می‌شوند و جمع‌بندیِ انجام‌شده با «تلاش دوباره برای جمع‌بندی» قابل تکرار است.

### حذف از جمع‌بندی

`state.excludedFromSynthesis` در `newState` (مجموعه شناسه مدل‌ها). دکمه کارت مانیتور (`council:excludeFromSynthesis`) مدل را حذف یا برمی‌گرداند؛ `buildTranscript` در `scenarios.js` با گزینه `{ excluded }` جواب‌های آن مدل را از رونوشتی که به جمع‌بندی‌کننده می‌رسد کنار می‌گذارد — در همه دورها. گزارش‌ها رکورد کامل را نگه می‌دارند و فقط یک خط «از جمع‌بندی حذف شده: …» اضافه می‌کنند (`excludedNames` در `export.js`).

### حالت فقط یک دور

`roundsOverride` برابر ۰ در فرم (ورودی دورها `min="0"`)، در `council:start` و `validatePreset` پذیرفته می‌شود و `buildPhaseList` و `estimateDebate` صفر را به‌جای پیش‌فرض سناریو نمی‌گیرند (تست صریح `== null` به‌جای `||`، چون ۰ falsy است) — فقط دور جواب مستقل ساخته می‌شود و بعد جمع‌بندی می‌آید. `newState` هم صفر را نگه می‌دارد (همان اصلاح `||`).

### جدول مقایسه در جمع‌بندی

تنظیم `comparisonTable` (پیش‌فرض روشن) در «تنظیمات خروجی». در `runSynthesis`، بعد از ساختن پرامپت جمع‌بندی، دستور جدول (`comparisonInstructionFor` در `scenarios.js`، با ستون‌های مدل | موضع | دلیل اصلی) به همان پرامپت اضافه می‌شود — فقط پرامپت جمع‌بندی، نه پرامپت‌های دورها.

### آمار هر جواب

هر رکورد جواب از قبل `chars` و `durationMs` داشت؛ حالا نمایش داده می‌شوند: خط آمار زیر هر کارت مانیتور (`report.answerStats` در `sidepanel.js`) و خط آمار زیر هر جواب در Word (با فونت کمرنگ)، Markdown، رونوشت متنی و HTML. ضمیمه Word از قبل جدول کاراکتر/ثانیه داشت و دست نخورده مانده است.

### تلاش دوباره خودکار

تنظیم `autoRetry` (پیش‌فرض خاموش) در «تنظیمات خروجی». در `runPhase`، اگر اولین تلاش ناموفق بود و مناظره هنوز در حال اجراست (توقف کاربر، وضعیت را از `running` بیرون می‌برد و تلاش دوباره انجام نمی‌شود)، یک بار دیگر با `clearFirst: true` تلاش می‌شود — چون تلاش ناموفق ممکن است پرامپت را در کادر پیام جا گذاشته باشد. سقف: یک بار برای هر مدل+دور در هر اجرا (`autoRetriedKeys`، در شروع `runDebate` پاک می‌شود).

### دوباره پرسیدن از تاریخچه

دکمه «دوباره بپرس» در هر کارت تاریخچه (`reaskFromHistory` در `sidepanel.js`): سوال و تنظیمات همان مناظره قدیمی (سناریو، مدل‌ها، جمع‌بندی‌کننده، دورها) را در فرم می‌گذارد؛ تاریخچه رکورد کامل مناظره را نگه می‌دارد (`trimDebateForHistory` فقط تب/پنجره/کارها را حذف می‌کند)، پس چیزی از دست نمی‌رود.

### آستانه فیلتر جواب‌های کوتاه

تنظیم `minAnswerChars` (پیش‌فرض ۳۰، بازه ۰ تا ۲۰۰) در «تنظیمات خروجی». `sendToAI` آن را با پیام `council:send` به content script می‌فرستد (و تست نشانه‌ها و کشف نشانه‌ها هم همان مقدار را می‌گیرند)؛ `isJunkAnswerText` در `content.js` به‌جای عدد ثابت ۳۰ از آن استفاده می‌کند (پارامتر دوم برای تست‌ها). دو قانون دیگر فیلتر — تک‌توکن و ساعت تنها — مستقل از آستانه باقی می‌مانند.

## تست‌ها

تست‌ها با Node و `assert` نوشته شده‌اند؛ بدون مرورگر و بدون
وابستگی خارجی (به‌جز `docx` برای تست خروجی Word). از پوشه `build`
اجرا می‌شوند:

```sh
cd build
node tests/test-adapters.js
node tests/test-v028.js
# یا همه:
for f in tests/test-*.js tests/smoke-docx.js; do node "$f" || exit 1; done
```

| فایل تست | پوشش |
|---|---|
| `test-adapters.js` | رکوردهای آداپتور و fallback نشانه‌ها (۲۶۶ چک) |
| `test-scenarios.js` | ساخت پرامپت سناریوها و جایگاه‌ها |
| `test-i18n.js` | رشته‌های دو زبانه + ساخت نمونه `.docx` فارسی/انگلیسی |
| `test-extraction.js` | استخراج جواب از DOM |
| `test-reset.js` | «موضوع جدید» و بازنشانی وضعیت |
| `test-v024.js` | تشخیص تب اشتباه، تزریق دوباره کانتنت‌اسکریپت، پنجره شناور |
| `test-v025.js` | لیست کشویی انتخاب مدل‌ها |
| `test-v026.js` | رگرسیون ۰٫۲٫۵: پاک کردن ورودی هرگز جلوی ارسال را نمی‌گیرد |
| `test-v027.js` | پنجره شناور تک‌نمونه‌ای (۳۸ چک) |
| `test-v028.js` | تاریخچه، اعلان، تست سلامت، ادامه مناظره، اصلاح خودکار نشانه‌ها، رونوشت/JSON (۸۳ چک) |
| `smoke-docx.js` | ساخت واقعی فایل `.docx` و بررسی zip بودن آن |

هر نسخه جدید یک فایل `test-vXXX.js` دارد و چک‌های نسخه در
تست‌های قدیمی به نسخه جدید به‌روز می‌شوند. تست زنده با سایت‌های
واقعی جای این تست‌ها را نمی‌گیرد؛ به‌ویژه نشانه‌ها فقط با تست
زنده روی سایت واقعی تأیید می‌شوند.

## ساخت و انتشار

```sh
# بازسازی باندل کتابخانه Word (فقط وقتی docx آپدیت شود)
cd build
npm install
npx esbuild bundle-entry.js --bundle --format=iife --minify --outfile=../vendor/docx.bundle.js

# ساخت زیپ نصب (از ریشه پروژه؛ node_modules و docs در زیپ نیست)
zip -r ai-debate-extension-vX.Y.Z.zip . -x 'build/node_modules/*' 'docs/*'
```

**چک‌لیست افزایش نسخه:**
۱. `version` در `manifest.json`؛
۲. `app.version` در `i18n.js` (فارسی با ارقام فارسی، انگلیسی با ارقام لاتین)؛
۳. چک‌های نسخه در تست‌های قدیمی + یک فایل `test-vXXX.js` جدید؛
۴. اجرای همه تست‌ها؛
۵. پوش به `main` در گیت‌هاب + زیپ جدید؛
۶. اضافه کردن یک خط به بخش «نسخه» در `README.md`.

## محدودیت‌های شناخته‌شده

- **نشانه‌ها می‌شکنند.** سایت‌ها ظاهرشان را عوض می‌کنند؛ تست
  زنده بعد از هر تغییر لازم است. نشانه‌های Gemini برای ارسال/توقف/
  جواب ناقص‌اند ولی با fallbackها کار می‌کند.
- **سقف اکانت رایگان** (به‌ویژه Claude) ممکن است وسط مناظره مدل را
  متوقف کند؛ دکمه‌های «دوباره تلاش کن» / «رد شو» / «اجباری
  تمام‌شده اعلام کن» برای همین است.
- **فیلتر جواب‌های کوتاه:** فیلتر junk در استخراج جواب، جواب‌های
  خیلی کوتاه (کمتر از ۳۰ کاراکتر، برچسب تک‌کلمه‌ای) را رد می‌کند؛
  ممکن است یک جواب واقعاً کوتاه هم رد شود.
- **سرویس‌ورکر ممکن است متوقف شود.** وضعیت ذخیره می‌شود و کارها
  بعد از راه‌اندازی دوباره ادامه پیدا می‌کنند، ولی تضمین صددرصدی
  نیست.
- **پنجره شناور و پنل کناری دو نمونه از یک صفحه‌اند** و وضعیت را
  با broadcast هم‌زمان می‌گیرند؛ ولی فقط یکی از آن‌ها در یک لحظه
  باز است (بخش «پنجره شناور»).

---

<a id="architecture-english"></a>

<div align="center">

# 🏛️ AI Council Architecture

### Architecture of the "AI Council" Chrome extension — current version: **1.1.0**

[🌐 فارسی](#معماری-شورای-هوش-مصنوعی) · [English](#architecture-english)

</div>

---

One topic goes to several AIs, their answers pass between them so
they challenge each other, and one AI writes the final synthesis.

This document is for someone who wants to understand the code, change
it or continue it — not for the end user (install and usage are in
`README.md`).

## Design principles

- **No API key, no server.** The extension works with the user's own
  logged-in accounts on the AI sites. No request goes to a middleman
  server, and no data leaves the browser.
- **Offline as far as possible.** The Word output is built with a
  library bundled inside the extension itself. No CDN or external
  library is loaded at run time.
- **Classic scripts, no modules, no build tooling for the extension
  itself.** Every `.js` file is written in classic style and loaded
  through a `<script>` tag or `importScripts`. Shared globals
  (`AI_ADAPTERS`, `SCENARIOS`, `I18N`) pass between them. Only the
  Word library is bundled with esbuild (see "Build and release").
- **Node-safe for tests.** The same files load in Node through
  `module.exports`, so the pure logic (adapters, scenarios,
  translations, Word output) can be tested without a browser. The
  tests live in `build/tests/`.
- **Selectors are best-effort.** AI sites change their layout without
  notice, so every field has several fallback selectors, there is a
  generic fallback too, and the user can see, test and edit every
  selector from the settings.

## Overview — three parts running

```mermaid
flowchart LR
    Panel[Side panel\nsidepanel.js] <-->|council:* messages| BG[Service worker\nbackground.js]
    BG <-->|council:* messages| CS[Content script\ncontent.js in each site tab]
    CS <-->|DOM: type, click, read answer| Site[AI site\nChatGPT / Claude / ...]
    Panel -->|Build file| Export[export.js + bundled docx]
```

| Part | Main files | Where it runs |
|---|---|---|
| User interface | `sidepanel.html`, `sidepanel.css`, `sidepanel.js` | Chrome side panel (and floating window) |
| Coordinator | `background.js` | Service worker (MV3) |
| Runner in the site | `content.js` + `adapters.js` | Inside each AI site tab |
| Shared data and logic | `adapters.js`, `scenarios.js`, `i18n.js`, `export.js` | Everywhere (classic + Node) |

**Why the sites cannot be embedded in the extension (iframe)?**
AI sites block `iframe`. So every model opens in its own **popup
window**, and the windows are tiled side by side so the user sees
them at once. The live monitor in the panel shows the state of every
model.

## File map

| File | Role |
|---|---|
| `manifest.json` | Manifest V3; service worker, side panel, content scripts (10 sites), permissions (`tabs`, `storage`, `sidePanel`, `scripting`, `downloads`, `alarms`, `windows`), icons |
| `background.js` | The heart of the extension: debate state, readiness check, running rounds, voting, synthesis, window and tab management, log |
| `content.js` | Running prompts on the site page: finding the input box, typing the prompt, clicking send/stop, waiting for the answer to finish and reading it |
| `adapters.js` | The 10 sites: address, input, send/stop button, answer, login state and error texts — every field has several fallback selectors |
| `scenarios.js` | 4 built-in scenarios + custom scenarios; building the first-round, respond-round and synthesis prompt texts; extracting the fact-check table rows |
| `i18n.js` | Every UI string in Persian and English + translate and number-format helpers |
| `sidepanel.html` / `sidepanel.css` / `sidepanel.js` | Main form (question, scenario, model picker, synthesiser), menu and modals (scenarios, adapters, output, log, about), live monitor, Word/print/log download |
| `export.js` | Building the Word file (`.docx`) and the print HTML from a finished debate; Persian RTL with B Nazanin, English LTR with Calibri |
| `print.html` / `print.js` | Print view; reads the last debate from `storage` and shows the same print HTML from `export.js` |
| `vendor/docx.bundle.js` | The open-source `docx` library bundled with esbuild; available in the panel as `window.docxLib` |
| `_locales/fa/messages.json`, `_locales/en/messages.json` | Extension name and description for Chrome (the manifest uses `__MSG_appName__`); panel strings live in `i18n.js`, not here |
| `icons/` | 16, 48 and 128 pixel icons |
| `screenshots/` | Demo screenshots for the README and the Edge store |
| `docs/` | Persian and English privacy policy (for Edge store listing) |
| `build/` | `package.json` and `bundle-entry.js` for building the `docx` bundle; `build/tests/` holds the Node tests |

## How a debate flows

1. **Start the readiness check** — the panel sends `council:start`.
   For every selected model, the service worker opens a tab/window
   (if not open) and asks the content script for `council:readiness`:
   is a tab open? Logged in? Is the input box found and enabled? Is
   there an error banner or a usage cap? The result shows as a
   green/red checklist in the panel. A debate starts only when all
   are green, or the user clicks "Start with ready models".
2. **Start the debate (`council:begin`)** — the round list is built:
   one first round (each model's independent answer) + `N` respond
   rounds (each scenario's default, changeable per run between 1 and
   3). In a respond round, every model gets its own answer and the
   others' answers, and critiques or revises them.
3. **Running each round** — the service worker builds the prompt
   (`scenarios.js`) and hands it to each model's content script with
   `council:send`. The content script types the text into the box,
   clicks send, waits for the answer to finish and returns the final
   text with `council:answer`. Progress (character count) reaches the
   panel live with `council:progress`. A model that errors becomes
   `error` and drops out of later rounds, unless "Retry" is clicked.
4. **Synthesis** — when the synthesiser is `auto`, a vote happens
   first: the last round's answers go to every participant numbered
   (without names), and each returns the number of the best answer.
   The winner becomes the synthesiser. When the vote fails, the
   default synthesiser from the settings is used. The synthesiser can
   be a model **outside the debate**; the full debate text reaches it
   in 3000-character chunks.
5. **End** — the finished debate is stored under the `lastDebate`
   key in `storage`, so the Word download, print and "Download error
   report" stay available after the panel closes.

```mermaid
flowchart TD
    A[Question + scenario + models] --> B[Readiness check]
    B -->|All green or start with ready ones| C[First round: independent answers]
    C --> D[Respond rounds: critique the others' answers]
    D --> E{Synthesiser is auto?}
    E -->|Yes| F[Vote between participants]
    E -->|No| G[Synthesis with the picked model]
    F --> G
    G --> H[Save lastDebate]
    H --> I[Download Word / print / log]
```

## Message protocol

Every message starts with `council:`.

### Panel ←→ service worker (`chrome.runtime.sendMessage`)

| Message | Direction | What it does |
|---|---|---|
| `council:getState` / `council:getSettings` / `council:getScenarios` / `council:getAdapters` | Panel ← worker | Read state, settings, scenarios and adapters (with the user's overrides) |
| `council:saveSettings` / `council:saveScenarios` / `council:resetScenarios` | Panel → worker | Save settings and scenarios |
| `council:saveAdapterOverrides` / `council:resetAdapterOverrides` | Panel → worker | Save/reset the user's edited selectors |
| `council:testSelectors` | Panel → worker | Test one model's selectors on its open tab |
| `council:start` / `council:recheck` / `council:begin` | Panel → worker | Readiness check, re-check, start the debate |
| `council:stop` / `council:retry` / `council:skip` / `council:forceDone` | Panel → worker | Stop the debate; retry, skip or force-done for one model |
| `council:retrySynthesis` | Panel → worker | Retry the synthesis |
| `council:resume` | Panel → worker | Resume an interrupted debate from the round it stopped at (see "0.2.8 features") |
| `council:pauseDebate` / `council:resumeDebate` | Panel → worker | Manually pause / resume a running debate (see "1.0.0 features") |
| `council:rerun` | Panel → worker | Re-run with the same question, scenario and selected models (see "1.0.0 features") |
| `council:getPresets` / `council:savePreset` / `council:deletePreset` | Panel → worker | Read / save / delete presets; built-ins cannot be deleted (see "1.0.0 features") |
| `council:exportBackup` / `council:importBackup` | Panel → worker | Full backup export / import (settings, scenarios, selectors, presets, history) (see "1.0.0 features") |
| `council:editAnswer` | Panel → worker | Edit one model's answer in the current round by hand (see "1.1.0 features") |
| `council:excludeFromSynthesis` | Panel → worker | Exclude / include a model in the synthesis transcript (see "1.1.0 features") |
| `council:getHistory` / `council:deleteHistory` | Panel → worker | Read the debate history / delete one item or all |
| `council:testAllAdapters` | Panel → worker | Health check for all 11 models, with per-model progress |
| `council:autoFixAdapter` | Panel → worker | Automatic selector fix for one model through live-page discovery |
| `council:reset` | Panel → worker | "New topic": clear the state and close the debate tabs |
| `council:closeWindows` | Panel → worker | Close the model windows |
| `council:popout` / `council:closeFloating` | Panel → worker | Open the floating window / close it (see "Floating window") |
| `council:state` | Worker → panel (broadcast) | Broadcast the new state to every panel instance (side panel and floating window update together) |
| `council:healthProgress` | Worker → panel | Health check progress: each model's result as soon as it is ready |
| `council:answer` / `council:progress` | Content → worker | A job's final answer / typing progress |

### Service worker ←→ content script (`chrome.tabs.sendMessage`)

| Message | What it does |
|---|---|
| `council:ping` | Is the content script alive, and which adapter did it detect? |
| `council:readiness` | Logged in? Input found/enabled? Errors? |
| `council:send` | Type the prompt, send it, wait for the answer (`{ text, jobId, timeoutMs }`) |
| `council:clearInput` | Clear the input box before a new prompt (best-effort; never blocks sending) |
| `council:getText` | Read the current answer (for "force done") |
| `council:testSelectors` | Report whether each selector matched on the page |
| `council:discoverSelectors` | Discover selectors on the live page by trial and error (for auto-fix; see "0.2.8 features") |
| `council:abort` | Stop waiting for an answer |

## State and storage

The debate state lives in the service worker memory (`state`) and at
the same time in `chrome.storage.local`, because Chrome may stop the
service worker mid-debate. Every state mutation is saved (`saveNow`),
and running jobs are recorded in `state.pendingJobs` so they stay
trackable after a worker restart. "New topic" increments the
`debateEpoch` counter so old running jobs do not write into the fresh
state. During a debate, a one-minute alarm (`council-keepalive`) keeps
the worker awake.

| `storage.local` key | Content |
|---|---|
| `councilState` | The full debate state (`newState` in `background.js`: question, scenario, participants, rounds, answers, per-model state, log, error, start/end time) |
| `councilSettings` | Settings: UI language, report language, default synthesiser, text chunk size, output instructions, report font, debate finished notification (`notifyOnDone`), answer length (`answerLength`: `short` / `medium` / `long`), comparison table in the synthesis (`comparisonTable`, default on), automatic retry (`autoRetry`, default off), minimum answer length (`minAnswerChars`, default 30) |
| `scenarios` | Scenario records (built-in + custom + user edits) |
| `adapterOverrides` | The user's edited selectors per site |
| `lastDebate` | The last finished debate, for Word and print |
| `debateHistory` | Debate history: up to the last 10 debates, newest first. Every record is `{ id, debate, savedAt }`, where `debate` is the trimmed finished state (no tabs/windows/running jobs, log capped at 100 lines) |
| `councilPresets` | The user's custom presets (array; the built-in presets live in code and are not stored) |
| `council:floatingWindowId` | The floating window id, when open |

State shape (`newState`): `id` (the debate's unique id, for history),
`status` (`idle` and the debate stages), `question`, `scenarioId`,
`participantIds`, `synthesizer` (`auto` or a model id),
`roundsOverride`, `debateLang`, `tabs` and `windows` (each model's
tab/window id), `readiness`, `excludedFromSynthesis` (models excluded from the synthesis transcript), `paused` (manual pause; the run loop waits between rounds and before synthesis), `phases`, `currentPhase`, `answers`,
`aiStatus` (per model: `waiting` / `typing` / `done` / `error` /
`skipped` / `dropped`), `aiChars`, `synthesis`, `transcript`,
`pendingJobs`, `log` (at most 500 records), `error`, `startedAt`,
`finishedAt`.

## Adapters and selectors

Every adapter in `adapters.js` is one record:

```js
{
  id: 'chatgpt', name: 'ChatGPT', host: 'chatgpt.com',
  url: 'https://chatgpt.com/', newChatUrl: 'https://chatgpt.com/',
  input: ['#prompt-textarea', 'textarea[data-id="root"]', /* ... */],
  sendButton: ['button[data-testid="send-button"]', /* ... */],
  stopButton: [/* ... */],
  answerItem: [/* ... */], answerContainer: [/* ... */],
  loginOut: [/* ... */], loginText: [/* ... */], errorTexts: [/* ... */]
}
```

- Every field has **several selectors**, tried in order.
- When no selector matches, the generic fallback steps in: the
  largest `contenteditable` / `textarea` on the page as the input,
  and the last large text block as the answer.
- Site detection by hostname happens with `getAdapterForHost`.
  `content.js` picks the adapter when the page loads and reads the
  user's overrides from `storage` (and updates on `storage` change).

**Adding a new AI:**
1. Add a record to `AI_ADAPTERS` in `adapters.js`.
2. Add its domain to `matches` and `host_permissions` in
   `manifest.json`.
3. Test the selectors with "Test selectors" in the settings, on the
   site's open tab.
4. Run the `build/tests/test-adapters.js` test.

**When a site changes its layout:** first test the selectors from
the "AIs and selectors" menu. A small change is fixed from the
settings. A full site redesign needs an `adapters.js` update.

## Scenarios

A scenario record is plain data (JSON), so the user can edit it, save
it and export/import it as JSON. The text fields are Persian, and the
English version lives in the `en` sub-object (when missing, Persian
is used).

| Field | Meaning |
|---|---|
| `name`, `description` | Name and description |
| `defaultRespondRounds` | Default respond-round count (1 to 3) |
| `anonymous` | Hide the model names in critiques |
| `outputFormat` | Synthesis output format |
| `openingTemplate` | First-round prompt |
| `respondTemplates.first` / `.rest` | Respond-round prompts — first round / later rounds |
| `synthesisTemplate` | Synthesis prompt |

Placeholders in the templates: `{question}` is the question, `{own}`
is the model's own answer, `{others}` is the other answers (named or
anonymously labelled), `{transcript}` is the full debate text for the
synthesiser. Round model: one first round + `N` respond rounds. The
first respond round uses `respondTemplates.first`, the rest use
`respondTemplates.rest`. The round count of a run can change without
changing the stored scenario.

**Output instructions** (`DEFAULT_OUTPUT_INSTRUCTIONS` in
`scenarios.js`) are added to every content prompt (first round,
respond rounds, synthesis — not voting): readable Persian when an
English word appears inside a Persian sentence, short answers and
plain text without tables or formatting, so the answer can be copied
into another model. The user can change them per language in the
settings, or leave them empty (empty means nothing is added).

## Word output and print

- `export.js` builds the `.docx` file with the `docx` library: the
  question, every model's answers round by round with the author
  name, the "path to the conclusion", the final synthesis with its
  author name, and an appendix. The fact-checking scenario also has
  a claims table (true/false/unclear + source).
- **Bilingual:** a Persian report is RTL with the B Nazanin font
  (changeable in the settings), an English report is LTR with
  Calibri. Latin phrases inside Persian text are written as separate
  LTR runs with the proofing language set to `en-US`, and Persian
  runs are `fa-IR`, so Word's spell checker checks each part in the
  right language. No direction-control characters (U+2066/U+2069)
  ever enter the text.
- `print.html` / `print.js` show the same report as a printable
  page. `print.html` is listed in the manifest's
  `web_accessible_resources` so it can open in a tab.

## Internationalisation

Every UI string lives in `i18n.js` with a stable key and two values,
`fa` and `en` (`I18N.t(lang, key, vars)`). When a key is missing in a
language, Persian is returned; when it is missing in both, the key
itself shows (it never crashes). The panel applies texts with
`data-i18n` and `data-i18n-aria`. The UI language changes from the
menu, and `document.lang/dir` change with it (RTL/LTR).
**Adding a string:** add the key in both languages in `i18n.js` and
use `data-i18n` in the HTML.

## Floating window (0.2.7)

The side panel can turn into a separate popup window with the
"Floating window" button (in the menu and in the top corner of the
main form, next to the menu button). Only **one** panel window can be
open:

- Popping out closes the side panel (`window.close()` in
  `sidepanel.js` after a successful `council:popout`).
- Opening the side panel while a floating window is open closes the
  floating window (`council:closeFloating` at the start of the panel
  `init`).
- The floating window opens at `sidepanel.html?floating=1`, and the
  panel hides both floating buttons with the `floating-mode` class on
  `body`, so no duplicate window is created.
- The service worker keeps the floating window id in
  `council:floatingWindowId` so it survives a worker restart. A stale
  id (a window the user closed with the × button) is forgotten.

## 0.2.8 features

### Debate history

Every finished debate (successful or errored) is stored with its
unique id in `debateHistory`, up to the last 10, newest first
(`trimDebateForHistory` in `background.js` builds the trimmed state;
saving the same id again — for example after "Retry synthesis" —
replaces the record instead of duplicating it). From the "Debate
history" menu, any item can be **viewed** (read-only: the panel shows
that debate and the live buttons stay disabled; "Back" returns the
live state), downloaded as **Word** again, or **deleted**. "Clear
all" empties the history. "New topic" does not clear the history.

### Debate finished notification

When a debate ends (successful or errored), if the `notifyOnDone`
setting is on (default: on, in "Output settings"), a Chrome
notification (`chrome.notifications`, id `council-done`) arrives with
the question. Clicking it brings the panel forward. The
`notifications` permission in `manifest.json` exists for this, and it
is explained in the privacy policy.

### Health check for all models

The "Test all models" button in the "Model health" menu checks all
11 models one by one (`council:testAllAdapters`): for each site it
first looks for an open tab of that site (`findTabForHost`), and when
there is none it opens a background tab (`openAdapterTab`) that stays
open afterwards. Then `probeAdapter` runs the same readiness check on
that tab. Each model's result reaches the panel as soon as it is ready
through `council:healthProgress`, and the table updates in place.
Next to every failed model there is an "Auto-fix" button.

### Resume an interrupted debate

The debate state is stored in `storage`, so when Chrome closes
mid-debate or the service worker restarts, the `running`/`error`
state stays with its rounds and answers. The panel shows a "Resume
interrupted debate" banner when the live state broadcasts have been
quiet for more than 60 seconds (meaning no debate is really running).
`council:resume` re-opens the windows of models whose tabs are gone,
checks readiness again (fewer than 2 ready models is an error) and
continues `runDebate({ resume: true })` from the current round.
Models that already have a `done` answer in this round are not asked
again (`runPhase` skips `done` answers; errored answers are retried).
The `debateRunning` flag in the worker memory blocks two runs at
once. Because the flag is `false` after a worker restart, resuming
after a restart works.

### Automatic selector fix

When a model site changed its layout and the selector test fails, the
"Auto-fix" button (in "AIs and selectors" and next to every failed
model in the health check) searches the live page of that site for
the needed selectors (`council:autoFixAdapter` in the service worker
→ `council:discoverSelectors` in `content.js`):

- **Message box:** visible editable candidates are scored — being
  near the bottom of the page, hint text (`placeholder`/`aria-label`
  with words like message or question), size, and the `textarea`
  type. The best candidate becomes a stable selector with
  `selectorFor` (in order: `data-testid`, `aria-label`, unique id,
  unique non-generated class, parent structural selector).
- **Send button:** buttons inside the message box form (or its
  nearest container) whose label matches "send" or that have
  `type=submit`.
- **Answer messages:** first the assistant messages by role
  (`data-message-author-role="assistant"`), then the last large text
  block in `<main>`. The conversation container is `main`.
- **The stop button and login selectors are never guessed:** the stop
  button only exists while an answer is generating, so it cannot be
  discovered from an idle page. When the user is not logged in,
  auto-fix does not start at all and says to sign in first
  (`err.notLoggedIn`).

The discovered selectors go **first** in the stored selector list,
and the old ones stay as fallbacks. Then a fresh test
(`council:testSelectors`) confirms that the message box and the send
button are now found (`verified`). Discovery lives in
`discoverSelectors` and `selectorFor` in `content.js`, and its tests
are in `tests/test-v028.js`.

### Copy transcript and JSON download

In the result section, "Copy transcript" puts the same text as the
Word report into the clipboard as plain text (`buildTranscriptText`
in `export.js`, with an `execCommand` fallback when the clipboard API
is unavailable), and "Download JSON" takes the debate state without
tabs/windows/running jobs (`trimDebateForDownload`). Both work on the
live debate and on a debate viewed from the history.

## 1.0.0 features

### Quick presets

Four built-in combinations in `BUILTIN_PRESETS` (`background.js`): technical decision (critique; ChatGPT, Claude, Gemini), fact check (fact-checking; Perplexity, ChatGPT, Gemini; Perplexity as synthesiser), quick brainstorm (brainstorming; ChatGPT, Gemini), deep analysis (Claude, ChatGPT, DeepSeek). A preset carries scenario, participants, synthesiser and respond rounds — never the question. The user's custom presets live in `councilPresets` (`validatePreset` checks the scenario, model count, synthesiser and rounds); a built-in preset cannot be deleted. Applying a preset only fills the panel form; the debate starts with the usual start button.

### Re-run with other models

`council:rerun` (`rerunDebate`): cancels running jobs, closes the tabs, and builds a fresh state that keeps the question, scenario, rounds, synthesiser and selected models — with no automatic preflight; the panel returns to the setup form so the user changes models and presses "Start readiness check" again. A finished debate asks for confirmation first, like "New topic" (`resetNeedsConfirm`).

### Manual pause

`state.paused` in `newState`; the "Pause" button in the live monitor (`council:pauseDebate`) sets it, and the `runDebate` loop waits in `waitWhilePaused` before each round and before synthesis. "Resume" (`council:resumeDebate`) releases the waiter with `releasePause`; "Stop" and "New topic" release it too, so a paused debate can never lock the loop. Resuming an interrupted debate after a worker restart clears `paused`.

### Answer-length control

The `answerLength` setting (`short` / `medium` / `long`; default `medium`) in "Output settings". `currentOutputInstruction` in `background.js` appends the length instruction (`lengthInstructionFor` in `scenarios.js`) after the output instruction on content prompts (opening, respond, synthesis); `medium` adds nothing, so earlier behaviour is unchanged.

### Full backup

`council:exportBackup` builds one JSON file (`{ version: 1, app, exportedAt, data }`) with five sections: `settings`, `scenarios`, `adapterOverrides`, `presets` (custom), `history`. `council:importBackup` validates the file's shape: settings accept only known keys (unknown keys are dropped), scenarios are checked with `validateScenario` and presets with `validatePreset`, selectors are kept only for known models, and history is cut to 10 items. An invalid file is rejected with `err.backup.invalid` and nothing is written over the current settings.

### Markdown export

`buildMarkdown` in `export.js` writes the same content as the transcript in Markdown: `#` title, `##` rounds, `###` models, the claims table with an `| --- |` separator line, and the synthesis with a **synthesiser** line. The "Download Markdown" button in the result section creates `monazere-YYYY-MM-DD.md`.

### Pre-start usage estimate

`estimateDebate` in `scenarios.js` (a pure, testable function): prompt templates are measured for real with the question substituted; answers that do not exist yet are estimated from the length setting (`LENGTH_ANSWER_CHARS`: short 500, medium 1500, long 3500 characters), and the synthesis transcript from the same assumptions; the peer vote (only with automatic synthesis) counts each last-round answer as 1500 characters. It returns `{ chars, messages, perModel, synthChars, synthMessages }`. The panel (`updateEstimate` in `sidepanel.js`) shows it under the form and refreshes it on every form change; it hides while a debate runs or the question is empty. The estimate is an estimate, not a promise.

### Kimi — the 11th model

The `kimi` record in `adapters.js` (`kimi.com`, `https://www.kimi.com/`) and its host in `manifest.json` (both `content_scripts.matches` and `host_permissions`). Its selectors are generic and provisional for now (message box `textarea`, send button `button[type="submit"]`, and the like) and have not been tested live; the way to fix them is the "Auto-fix" button in the model settings, which discovers the real selectors on the live page. The privacy policy lists 11 sites.

## 1.1.0 features

### Standalone HTML report

`buildHtmlReport` in `export.js`: the same content as the Word and print reports, as one self-contained HTML file (inline CSS, no external references) — for colleagues without Word; it opens in any browser. The "Download HTML" button is in the result section and on every history card (`downloadHtml` in `sidepanel.js`, file `monazere-YYYY-MM-DD.html`).

### Manual answer editing

The "Edit answer" button on each monitor card (`council:editAnswer`) replaces the current round's answer text with an inline editor; the edit draft lives in panel memory so a state broadcast never eats it. The answer record gets an `edited` flag, shown as an "(edited)" suffix in the reports. Fixing an errored answer by hand marks it `done` — the user supplied the text. An edit before the synthesis affects the synthesis; after it, only the reports (Word, Markdown, HTML, transcript) update, and the finished synthesis can be re-run with "Retry synthesis".

### Exclude from synthesis

`state.excludedFromSynthesis` in `newState` (a set of model ids). The monitor-card button (`council:excludeFromSynthesis`) excludes a model or brings it back; `buildTranscript` in `scenarios.js` takes an `{ excluded }` option and drops that model's answers from the transcript sent to the synthesiser — in every round. The reports keep the full record and only add an "Excluded from synthesis: …" line (`excludedNames` in `export.js`).

### One-shot mode

`roundsOverride` of 0 in the form (rounds input `min="0"`), accepted by `council:start` and `validatePreset`; `buildPhaseList` and `estimateDebate` no longer fall back to the scenario default for 0 (an explicit `== null` test instead of `||`, because 0 is falsy) — only the opening round is built, then the synthesis. `newState` keeps 0 too (the same `||` fix).

### Comparison table in the synthesis

The `comparisonTable` setting (default on) in Output settings. In `runSynthesis`, after the synthesis prompt is built, the table instruction (`comparisonInstructionFor` in `scenarios.js`, columns Model | Position | Main reason) is appended to that prompt — to the synthesis prompt only, never to the round prompts.

### Per-answer stats

Every answer record already had `chars` and `durationMs`; they are now shown: a stats line under each monitor card (`report.answerStats` in `sidepanel.js`) and under each answer in Word (muted), Markdown, the plain transcript and HTML. The Word appendix already had a chars/seconds table and is unchanged.

### Automatic retry

The `autoRetry` setting (default off) in Output settings. In `runPhase`, when the first attempt fails and the debate is still running (a user stop moves the status out of `running`, so no retry follows a stop), it is tried once more with `clearFirst: true` — the failed attempt may have left the prompt sitting in the composer. Cap: once per model+round per run (`autoRetriedKeys`, cleared at the start of `runDebate`).

### Ask again from history

The "Ask again" button on every history card (`reaskFromHistory` in `sidepanel.js`): it puts that past debate's question and setup (scenario, models, synthesiser, rounds) into the form. History keeps the full debate record (`trimDebateForHistory` only drops tabs/windows/jobs), so nothing is lost.

### Short-answer filter threshold

The `minAnswerChars` setting (default 30, range 0–200) in Output settings. `sendToAI` sends it with the `council:send` message to the content script (and the selector test and discovery get the same value); `isJunkAnswerText` in `content.js` uses it instead of the hardcoded 30 (second parameter for tests). The filter's other two rules — single token and bare time — stay independent of the threshold.

## Tests

The tests are written with Node and `assert`, no browser and no
external dependency (except `docx` for the Word output test). They run
from the `build` folder:

```sh
cd build
node tests/test-adapters.js
node tests/test-v028.js
# or all of them:
for f in tests/test-*.js tests/smoke-docx.js; do node "$f" || exit 1; done
```

| Test file | Coverage |
|---|---|
| `test-adapters.js` | Adapter records and selector fallbacks (266 checks) |
| `test-scenarios.js` | Scenario prompt building and placeholders |
| `test-i18n.js` | Bilingual strings + building sample Persian/English `.docx` files |
| `test-extraction.js` | Answer extraction from the DOM |
| `test-reset.js` | "New topic" and state reset |
| `test-v024.js` | Wrong-tab detection, content-script re-injection, floating window |
| `test-v025.js` | Model picker dropdown |
| `test-v026.js` | 0.2.5 regression: clearing the input never blocks sending |
| `test-v027.js` | Single-instance floating window (38 checks) |
| `test-v028.js` | History, notification, health check, debate resume, automatic selector fix, transcript/JSON (83 checks) |
| `smoke-docx.js` | Building a real `.docx` file and checking it is a zip |

Every new version gets a `test-vXXX.js` file, and the version checks in
the old tests move to the new version. A live test against the real
sites does not replace these tests. Selectors in particular are only
confirmed by a live test on the real site.

## Build and release

```sh
# Rebuild the Word library bundle (only when docx is updated)
cd build
npm install
npx esbuild bundle-entry.js --bundle --format=iife --minify --outfile=../vendor/docx.bundle.js

# Build the install zip (from the project root; node_modules and docs are excluded)
zip -r ai-debate-extension-vX.Y.Z.zip . -x 'build/node_modules/*' 'docs/*'
```

**Version bump checklist:**
1. `version` in `manifest.json`.
2. `app.version` in `i18n.js` (Persian with Persian digits, English with Latin digits).
3. The version checks in the old tests + a new `test-vXXX.js` file.
4. Run all tests.
5. Push to `main` on GitHub + a new zip.
6. Add one line to the "Versions" section in `README.md`.

## Known limitations

- **Selectors break.** Sites change their layout. A live test is
  needed after every change. Gemini's send/stop/answer selectors are
  incomplete but work through the fallbacks.
- **Free-account caps** (Claude in particular) can stop a model
  mid-debate. The "Retry" / "Skip" / "Force done" buttons exist for
  this.
- **Short-answer filter:** the junk filter in answer extraction drops
  very short answers (under 30 characters, single-word labels). A
  genuinely short answer may be dropped too.
- **The service worker may stop.** The state is saved and jobs
  continue after a restart, but there is no hundred-percent guarantee.
- **The floating window and the side panel are two instances of one
  page.** They receive the state together through broadcast, but only
  one of them is open at a time (see "Floating window").
