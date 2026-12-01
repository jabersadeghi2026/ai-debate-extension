<div align="center">

<img src="icons/icon128.png" width="128" alt="شورای هوش مصنوعی">

# 🧠 شورای هوش مصنوعی

### یک سوال، چند هوش مصنوعی، یک جوابِ بهتر.

**One question. Several AIs. One better answer.**

[![version](https://img.shields.io/badge/version-1.1.0-blue)](https://github.com/jabersadeghi2026/ai-debate-extension/releases)
[![Chrome](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![No API key](https://img.shields.io/badge/API%20key-not%20needed-brightgreen)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![Free](https://img.shields.io/badge/price-free-success)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![Languages](https://img.shields.io/badge/lang-fa%20%7C%20en-orange)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[🌐 English](#english) · [فارسی](#شورای-هوش-مصنوعی)

</div>

---

اکستنشن کروم برای **مناظره چند هوش مصنوعی**: یک موضوع را به چند هوش
مصنوعی می‌دهید، جواب‌ها را بین آن‌ها رد و بدل می‌کنید تا یکدیگر را
نقد کنند، و یک هوش مصنوعی جمع‌بندی نهایی را می‌نویسد.

بدون کلید API و بدون سرور؛ با اکانت‌های لاگین‌کرده خودتان در سایت
هوش مصنوعی‌ها کار می‌کند. همه‌چیز در مرورگر شما می‌ماند.

## ✨ چرا شورای هوش مصنوعی؟

- **🧠 به‌جای یک جواب، چند جواب:** ChatGPT ،Claude ،Gemini و بقیه
  را کنار هم می‌گذارید و می‌بینید کدام استدلال قوی‌تر است.
- **⚔️ نقد واقعی، نه تک‌جواب:** مدل‌ها جواب همدیگر را می‌خوانند،
  نقد می‌کنند و از جواب خودشان دفاع می‌کنند — تا ضعف‌های هر جواب
  معلوم شود.
- **🔑 بدون کلید API، بدون هزینه:** با همان اکانت‌های رایگانی که
  دارید کار می‌کند؛ نه سرور واسطه دارد، نه اشتراک.
- **📝 گزارش Word کامل:** سوال، همه جواب‌ها دور به دور، مسیر رسیدن
  به نتیجه و جمع‌بندی نهایی — آماده برای ارائه یا بایگانی.
- **🌐 فارسی و انگلیسی:** رابط کاربری، دستورهای مناظره و گزارش
  Word به هر دو زبان.

## 📸 نگاهی به اکستنشن

پنل کناری با سناریوی حقیقت‌یابی و لیست کشویی انتخاب مدل‌ها:

![پنل اکستنشن — سناریوی حقیقت‌یابی و انتخاب مدل‌ها](screenshots/panel-factcheck.png)

پنل با سوال «علم بهتر است یا ثروت؟» و جمع‌بندی‌کننده Gemini:

![پنل اکستنشن — سوال و جمع‌بندی‌کننده](screenshots/panel-topic.png)

پنجره‌های چیده‌شده سایت‌های مدل‌ها (ChatGPT و Claude) کنار هم:

![پنجره‌های چیده‌شده ChatGPT و Claude](screenshots/tiled-windows.png)

## 🚀 قابلیت‌ها

- **📄 گزارش HTML مستقل:** یک فایل HTML تکی با همان محتوای گزارش Word؛ برای فرستادن به همکارهایی که Word ندارند — مستقیم در مرورگر باز می‌شود.
- **✏️ ویرایش دستی جواب:** اگر جواب مدلی خراب یا ناقص آمد، خودتان متنش را اصلاح کنید پیش از اینکه به جمع‌بندی‌کننده برسد؛ جواب ویرایش‌شده در گزارش‌ها مشخص است.
- **🚫 حذف از جمع‌بندی:** جواب‌های بی‌کیفیت یک مدل را از رونوشتی که به جمع‌بندی‌کننده می‌رسد کنار بگذارید — بدون شروع دوباره مناظره.
- **⚡ حالت فقط یک دور:** فقط جواب مستقل + جمع‌بندی، بدون دور نقد؛ برای وقتی عجله دارید یا نمی‌خواهید سقف رایگان مصرف شود (دورهای پاسخ = ۰).
- **📊 جدول مقایسه در جمع‌بندی:** جمع‌بندی‌کننده مواضع مدل‌ها را در یک جدول مقایسه می‌کند (مدل | موضع | دلیل اصلی)؛ قابل خاموش کردن از تنظیمات خروجی.
- **⏱️ آمار هر جواب:** مدت زمان و تعداد کاراکتر هر جواب در مانیتور زنده و در همه گزارش‌ها.
- **🔁 تلاش دوباره خودکار:** اگر مدلی خطا داد، یک بار خودکار دوباره تلاش می‌کند (با کلید خاموش/روشن در تنظیمات خروجی).
- **🕘 دوباره پرسیدن از تاریخچه:** سوال یک مناظره قدیمی با همان تنظیمات برگردد توی فرم، آماده شروع دوباره.
- **🔍 آستانه فیلتر جواب‌های کوتاه:** کمترین طول جواب برای شمارش به‌عنوان جواب قابل تنظیم است (پیش‌فرض ۳۰ کاراکتر)؛ جواب واقعاً کوتاه هم گم نمی‌شود.
- **⚡ پیش‌تنظیم‌های آماده:** چهار ترکیب آماده (تصمیم فنی، بررسی ادعا، ایده‌یابی سریع، تحلیل عمیق) با یک کلیک؛ ترکیب خودتان را هم می‌توانید ذخیره کنید.
- **🔁 اجرای دوباره با مدل‌های دیگر:** همان سوال و سناریو، با مدل‌های دیگر — برای مقایسه مستقیم.
- **⏸️ توقف دستی:** وسط مناظره توقف بزنید، جواب‌ها را بخوانید، بعد از همان‌جا ادامه بدهید.
- **📏 کنترل طول جواب:** کوتاه / متوسط / مفصل — سقف اکانت رایگان کمتر مصرف می‌شود.
- **💾 پشتیبان‌گیری کامل:** همه تنظیمات، سناریوها، نشانه‌ها، پیش‌تنظیم‌ها و تاریخچه در یک فایل JSON؛ روی همین کروم یا یک کروم دیگر برگردانید.
- **📝 خروجی Markdown:** گزارش کامل به صورت Markdown، آماده چسباندن در گیت‌هاب و Notion.
- **📊 برآورد مصرف پیش از شروع:** پیش از شروع ببینید حدوداً چقدر کاراکتر در چند پیام فرستاده می‌شود.
- **🕘 تاریخچه مناظره‌ها:** ۱۰ مناظره آخر نگه داشته می‌شود؛ هر
  کدام را فقط‌خواندنی ببینید، دوباره Word بگیرید یا حذف کنید.
- **🔔 اعلان پایان مناظره:** وقتی مناظره تمام شد، نوتیف کروم با نام
  سوال می‌آید (از تنظیمات خروجی خاموش می‌شود).
- **🩺 تست سلامت همه مدل‌ها:** با یک دکمه، هر ۱۱ مدل چک می‌شوند؛
  نتیجه هر مدل همان لحظه در جدول می‌آید.
- **🔄 ادامه مناظره نیمه‌کاره:** اگر کروم وسط مناظره بسته شود،
  از همان دور ادامه می‌دهید؛ جواب‌های گرفته‌شده دوباره پرسیده
  نمی‌شوند.
- **🪄 اصلاح خودکار نشانه‌ها:** اگر سایتی ظاهرش را عوض کرده باشد،
  اکستنشن روی صفحه زنده دنبال کادر پیام و دکمه ارسال می‌گردد و
  خودش تنظیمات را اصلاح می‌کند.
- **📋 کپی رونوشت و دانلود JSON:** متن کامل مناظره را کپی کنید یا
  به صورت JSON ذخیره کنید.
- **🪟 پنجره شناور:** پنل را از کنار مرورگر جدا کنید و شناور
  نگه دارید؛ فقط یک پنل باز می‌ماند.
- **✅ بررسی آماده‌بودن:** پیش از شروع، برای هر مدل چک می‌کند تب
  باز است، لاگین کرده‌اید و کادر پیام فعال است — مناظره فقط با
  مدل‌های آماده شروع می‌شود.
- **🗳️ جمع‌بندی با رأی:** جمع‌بندی‌کننده را دستی انتخاب کنید یا
  بگذارید شرکت‌کننده‌ها به بهترین جواب رأی بدهند؛ جمع‌بندی‌کننده
  می‌تواند مدلی بیرون از مناظره هم باشد.
- **📝 گزارش Word و چاپ:** گزارش کامل و قابل چاپ، فارسی RTL با
  فونت B Nazanin و انگلیسی LTR با Calibri.

## 🤖 هوش مصنوعی‌ها

در هر مناظره ۲ تا ۴ مدل انتخاب می‌شود:

| مدل | نقش در مناظره |
|---|---|
| ChatGPT | شرکت‌کننده و جمع‌بندی‌کننده |
| Claude | شرکت‌کننده و جمع‌بندی‌کننده |
| Gemini | شرکت‌کننده و جمع‌بندی‌کننده |
| DeepSeek | شرکت‌کننده و جمع‌بندی‌کننده |
| Grok | شرکت‌کننده و جمع‌بندی‌کننده |
| Perplexity | شرکت‌کننده و **حقیقت‌یاب** (جست‌وجوی وب دارد) |
| Copilot | شرکت‌کننده و جمع‌بندی‌کننده |
| Meta AI | شرکت‌کننده و جمع‌بندی‌کننده |
| Mistral (Le Chat) | شرکت‌کننده و جمع‌بندی‌کننده |
| Qwen | شرکت‌کننده و جمع‌بندی‌کننده |
| Kimi | شرکت‌کننده و جمع‌بندی‌کننده |

## 🎭 سناریوها

هر سناریو یک مسیر آماده برای مناظره است؛ همه تنظیمات آن (تعداد
دورها، متن دستور هر دور، جمع‌بندی‌کننده، ناشناس یا نام‌دار بودن
نقد، قالب خروجی) قابل مشاهده، ویرایش و ذخیره است. تعداد دورهای
پیش‌فرض همه سناریوها ۱ است و برای هر اجرا هم می‌توان آن را عوض کرد.

| سناریو | کی خوب است؟ | مثال |
|---|---|---|
| 💡 **بارش افکار** | وقتی ایده‌های متنوع و زیاد می‌خواهید | «برای کاهش مصرف انرژی در خانه چه ایده‌هایی هست؟» |
| ⚔️ **نقد** | وقتی یک جواب دارید و می‌خواهید محک بخورد | «بهینه‌سازی کوره یا نصب پنل خورشیدی؟» |
| 🔬 **تحلیل عمیق** | موضوع پیچیده که جواب سطحی کافی نیست | «مزایا و معایب مهاجرت به انرژی خورشیدی برای یک کارخانه چیست؟» |
| 🔍 **حقیقت‌یابی** | وقتی می‌خواهید درستی یک ادعا را بسنجید | «آیا مصرف روزانه قهوه برای سلامت قلب ضرر دارد؟» |
| ✏️ **سناریوی شخصی** | از صفر بسازید؛ با خروجی و ورودی JSON | سناریو را می‌توان کپی کرد و نسخه تازه ساخت |

جمع‌بندی‌کننده را می‌توان دستی انتخاب کرد یا خودکار گذاشت؛ در حالت
خودکار شرکت‌کننده‌ها به بهترین جواب دور آخر رأی می‌دهند و برنده
جمع‌بندی را می‌نویسد. جمع‌بندی‌کننده می‌تواند مدلی بیرون از مناظره
هم باشد.

## 👥 برای چه کسانی است

برای هر کسی که اکانت رایگان در سایت‌های هوش مصنوعی دارد و می‌خواهد
به‌جای یک جواب، چند جواب را باهم بسنجد — بدون کلید API و بدون سرور.

- **🎓 دانشجو و پژوهشگر:** مقایسه توضیح‌ها و دیدگاه‌ها، بررسی درستی
  ادعاها، پیدا کردن ایده برای مقاله و پایان‌نامه.
- **🔧 مهندس و متخصص فنی:** سنجیدن راه‌حل‌های فنی با هم (مثلاً
  بهینه‌سازی کوره در برابر پنل خورشیدی)، پیدا کردن ضعف‌های یک طرح
  پیش از اجرا.
- **📊 مدیر و تحلیل‌گر:** گرفتن گزینه‌ها با مزایا و معایب و
  استدلال‌های موافق و مخالف، پیش از تصمیم‌گیری.
- **✍️ نویسنده و تولیدکننده محتوا:** بارش افکار برای زاویه‌های
  تازه، نقد پیش‌نویس و پیدا کردن حفره‌های استدلال.
- **🔎 هر کاربر کنجکاو:** وقتی یک سوال دارید و می‌خواهید ببینید
  هوش مصنوعی‌های مختلف چه جواب‌های متفاوتی می‌دهند و کدام استدلال
  قوی‌تر است.

## 🌐 زبان (فارسی و انگلیسی)

رابط کاربری به دو زبان فارسی و انگلیسی است؛ فارسی پیش‌فرض است و
چیدمان فارسی راست‌به‌چپ است، انگلیسی چپ‌به‌راست.

- **تغییر زبان رابط کاربری:** از منو (دکمه ☰) — فارسی / English.
  بلافاصله و بدون بارگذاری دوباره اعمال می‌شود و ذخیره می‌ماند.
- **زبان مناظره و گزارش:** در «تنظیمات خروجی» — «همان زبان رابط
  کاربری» (پیش‌فرض)، «فارسی» یا «English». دستورهای سناریو به
  هوش مصنوعی‌ها و گزارش Word و نمای چاپ به همین زبان ساخته می‌شوند.
  گزارش فارسی راست‌به‌چپ با فونت B Nazanin و گزارش انگلیسی چپ‌به‌راست
  با فونت Calibri است.
- **ویرایش سناریو به هر دو زبان:** در ویرایشگر سناریو، دکمه «زبان
  متن‌ها» بین متن‌های فارسی و انگلیسی جابه‌جا می‌شود؛ هر دو نسخه
  در همان سناریو ذخیره می‌شوند.

## ⬇️ نصب (بدون فروشگاه کروم)

فایل ZIP خود ریپو (آخرین نسخه main): [دانلود فایل ZIP](https://github.com/jabersadeghi2026/ai-debate-extension/archive/refs/heads/main.zip)

۱. این ریپو را دانلود کنید (یا `git clone` کنید).
۲. در کروم به نشانی `chrome://extensions` بروید.
۳. «حالت توسعه‌دهنده» (Developer mode) را روشن کنید.
۴. «Load unpacked» را بزنید و پوشه همین ریپو را انتخاب کنید.
۵. آیکن اکستنشن را بزنید تا پنل کناری باز شود.
۶. در سایت هوش مصنوعی‌هایی که می‌خواهید شرکت کنند، با اکانت خودتان
   لاگین کنید.

> انتشار در فروشگاه Edge (رایگان) در راه است؛ فعلاً نصب از همین
> ریپو انجام می‌شود.

## 🚀 استفاده

۱. سوال را بنویسید، سناریو و مدل‌ها را انتخاب کنید.
۲. «شروع بررسی آماده‌بودن» را بزنید؛ اکستنشن برای هر مدل چک می‌کند
   تب باز است، لاگین کرده‌اید و کادر پیام فعال است.
۳. وقتی همه سبز شدند، «شروع مناظره» را بزنید. سایت مدل‌ها به صورت
   پنجره‌های چیده‌شده باز می‌شوند (۲ مدل کنار هم، ۳ مدل سه ستون،
   ۴ مدل دو ردیف دو ستون) و مانیتور زنده در پنل کناری وضعیت هر مدل
   را نشان می‌دهد.
۴. بعد از جمع‌بندی نهایی، «دانلود Word» گزارش کامل مناظره را
   (سوال، جواب‌ها، مسیر رسیدن به نتیجه، جمع‌بندی، پیوست) به صورت
   فایل Word واقعی می‌سازد؛ «چاپ» هم همان گزارش را برای چاپ باز می‌کند.

## 💡 نکته‌های مهم

- **نشانه‌ها:** اکستنشن با نشانه‌های CSS دکمه ارسال و جواب را در
  صفحه هر سایت پیدا می‌کند. سایت‌ها گاهی ظاهرشان را عوض می‌کنند؛
  از منوی «هوش مصنوعی‌ها و نشانه‌ها» می‌توانید نشانه‌ها را تست کنید
  و در حالت پیشرفته ویرایش کنید. اگر تستی ناموفق بود، دکمه
  «اصلاح خودکار» روی صفحه زنده سایت دنبال نشانه‌ها می‌گردد و خودش
  تنظیمات را اصلاح می‌کند. تغییرهای کوچک از تنظیمات درست می‌شود؛
  بازطراحی کامل سایت نیاز به آپدیت کد دارد.
- **سقف اکانت رایگان:** اکانت‌های رایگان سقف دارند (به‌ویژه Claude)؛
  اگر مدلی وسط مناظره متوقف شد، از دکمه‌های «دوباره تلاش کن» یا
  «رد شو» استفاده کنید.
- **لاگ:** منوی «لاگ فعالیت» همه قدم‌ها را با ساعت نشان می‌دهد؛
  «دانلود گزارش خطا» لاگ کامل را به صورت فایل می‌دهد.

## 🆕 تازه‌ها در ۰٫۲٫۸

- 🕘 **تاریخچه مناظره‌ها** — ۱۰ مناظره آخر، با مشاهده، دانلود
  دوباره Word و حذف.
- 🔔 **اعلان پایان مناظره** — نوتیف کروم با نام سوال؛ قابل خاموش
  کردن از تنظیمات خروجی.
- 🩺 **تست سلامت هر ۱۱ مدل با یک دکمه** — نتیجه هر مدل همان لحظه
  در جدول می‌آید.
- 🔄 **ادامه مناظره نیمه‌کاره** — بعد از بسته شدن کروم، از همان
  دور ادامه می‌دهید.
- 🪄 **اصلاح خودکار نشانه‌ها** — کشف با سعی و خطا روی صفحه زنده
  سایت.
- 📋 **کپی رونوشت و دانلود JSON** — در بخش نتیجه.

## 🛠️ ساخت فایل Word

فایل Word با کتابخانه متن‌باز `docx` ساخته می‌شود که داخل خود
اکستنشن باندل شده است (`vendor/docx.bundle.js`)؛ کاملاً آفلاین و
بدون تماس شبکه‌ای. برای بازسازی باندل:

```sh
cd build
npm install
npx esbuild bundle-entry.js --bundle --format=iife --minify --outfile=../vendor/docx.bundle.js
```

## 🗂️ ساختار کد

- `manifest.json` — مانیفست نسخه ۳
- `background.js` — هماهنگی مناظره (بررسی آماده‌بودن، دورها، رأی‌گیری، جمع‌بندی)
- `content.js` — اجرای دستورها داخل صفحه هر سایت
- `adapters.js` — نشانه‌های هر سایت (۱۰ آداپتور)
- `scenarios.js` — سناریوها و ساخت دستورها
- `i18n.js` — دیکشنری‌های فارسی و انگلیسی (fa/en) و توابع ترجمه؛
  پنل کناری، صفحه چاپ و سرویس‌ورکر از آن استفاده می‌کنند
- `sidepanel.*` — پنل کناری (رابط کاربری)
- `export.js` — ساخت فایل Word و HTML چاپ
- `print.html` / `print.js` — نمای چاپ
- `vendor/docx.bundle.js` — کتابخانه Word (باندل‌شده، آفلاین)
- `build/` — ابزار ساخت (npm)؛ `node_modules` آن در گیت نیست

توضیح کامل معماری، جریان مناظره، پروتکل پیام‌ها و نحوه اضافه کردن
مدل یا سناریوی جدید در [`ARCHITECTURE.md`](ARCHITECTURE.md) است.

## 🤝 مشارکت

این پروژه متن‌باز است و مشارکت شما آن را بهتر می‌کند:

- ⭐ اگر به دردتان خورد، به ریپو **ستاره** بدهید؛ دیده شدنش به
  بقیه هم کمک می‌کند.
- 🐞 باگ یا ایده دارید؟ یک **Issue** باز کنید.
- 🔧 می‌خواهید مدل یا قابلیتی اضافه کنید؟ راهنمای «اضافه کردن یک
  هوش مصنوعی جدید» در [`ARCHITECTURE.md`](ARCHITECTURE.md) است؛
  Pull Request بفرستید.
- 🌐 ترجمه یا بهبود متن‌ها هم مشارکت است.

## ❓ پرسش‌های رایج

**آیا به کلید API نیاز دارد؟**
نه. اکستنشن با اکانت‌های لاگین‌کرده خودتان در سایت هوش مصنوعی‌ها
کار می‌کند؛ هیچ کلید API و هیچ سرور واسطه‌ای در کار نیست.

**آیا رایگان است؟**
بله، کاملاً رایگان؛ هم خود اکستنشن، هم استفاده از آن با اکانت‌های
رایگان سایت‌ها.

**اگر سایتی ظاهرش را عوض کرد چه می‌شود؟**
اول «تست نشانه‌ها» را بزنید؛ اگر ناموفق بود، «اصلاح خودکار» روی
صفحه زنده سایت دنبال نشانه‌های تازه می‌گردد و تنظیمات را اصلاح
می‌کند.

**مناظره نیمه‌کاره چه می‌شود؟**
اگر کروم بسته شود یا ورکر دوباره راه بیفتد، بنر «ادامه مناظره
نیمه‌کاره» می‌آید و مناظره از همان دور ادامه پیدا می‌کند.

**چرا جواب یک مدل کوتاه یا خالی است؟**
ممکن است سقف اکانت رایگان تمام شده باشد یا نشانه جواب آن سایت
عوض شده باشد؛ «دوباره تلاش کن» یا «اصلاح خودکار» را امتحان کنید.

**در فروشگاه کروم هست؟**
نه؛ فروشگاه کروم ثبت‌نام پولی می‌خواهد. انتشار در فروشگاه Edge
(رایگان) در راه است.

## 🔒 حریم خصوصی

هیچ سروری در کار نیست و هیچ داده‌ای از مرورگر شما خارج نمی‌شود؛
مناظره‌ها، تنظیمات و تاریخچه فقط در `chrome.storage.local` خودتان
ذخیره می‌شوند. متن کامل سیاست حریم خصوصی:
[فارسی](docs/privacy-policy-fa.md) ·
[English](docs/privacy-policy.md).

## 👤 سازنده

ساخته شده توسط **[جابر صادقی](https://github.com/jabersadeghi2026)**
— اگر ایده یا پیشنهادی دارید، Issue باز کنید.

## 📜 مجوز

این پروژه با مجوز MIT منتشر شده است؛ جزئیات در [LICENSE](LICENSE).

## 📦 نسخه

### ۱٫۱٫۰
- **گزارش HTML مستقل** برای اشتراک‌گذاری با همکارها
- **ویرایش دستی جواب** پیش از جمع‌بندی (با علامت «ویرایش‌شده» در گزارش)
- **حذف یک مدل از جمع‌بندی** (جواب‌ها در گزارش کامل می‌مانند)
- **حالت فقط یک دور** (دورهای پاسخ = ۰)
- **جدول مقایسه** در جمع‌بندی (قابل خاموش کردن)
- **آمار هر جواب** (زمان و کاراکتر) در مانیتور و گزارش‌ها
- **تلاش دوباره خودکار** با سقف یک بار (پیش‌فرض خاموش)
- **دوباره پرسیدن سوال از تاریخچه**
- **آستانه فیلتر جواب‌های کوتاه** قابل تنظیم (پیش‌فرض ۳۰ کاراکتر)

### ۱٫۰٫۰ — نسخه اول پایدار
- **پیش‌تنظیم‌های آماده** (۴ ترکیب آماده + ذخیره ترکیب خودتان)
- **اجرای دوباره با مدل‌های دیگر** (همان سوال و سناریو)
- **توقف دستی** وسط مناظره و ادامه از همان‌جا
- **کنترل طول جواب** (کوتاه / متوسط / مفصل)
- **پشتیبان‌گیری کامل** تنظیمات، سناریوها، نشانه‌ها، پیش‌تنظیم‌ها و تاریخچه در یک فایل JSON
- **خروجی Markdown** کنار Word و JSON
- **برآورد مصرف پیش از شروع** (کاراکتر و تعداد پیام، تخمینی)
- **Kimi** به‌عنوان یازدهمین مدل (نشانه‌ها به‌صورت آزمایشی؛ با «اصلاح خودکار» روی صفحه زنده درست می‌شود)

۰٫۲٫۸ — تاریخچه مناظره‌ها (۱۰ مورد آخر، با مشاهده، دانلود دوباره
Word و حذف)؛ اعلان پایان مناظره (نوتیف کروم، قابل خاموش کردن از
تنظیمات خروجی)؛ تست سلامت هر ۱۱ مدل با یک دکمه؛ ادامه مناظره
نیمه‌کاره بعد از بسته شدن کروم؛ اصلاح خودکار نشانه‌ها (کشف با
سعی و خطا روی صفحه زنده سایت)؛ کپی رونوشت و دانلود JSON.

۰٫۲٫۷ — دکمه پنجره شناور در گوشه فرم اصلی (کنار دکمه منو) و
تک‌پنجره‌ای شدن پنل: شناور کردن پنل کناری را می‌بندد و باز کردن پنل
کناری پنجره شناور را می‌بندد.

۰٫۲٫۶ — اصلاح رگرسیون ۰٫۲٫۵ در ارسال پیام: پاک کردن کادر ورودی پیش
از موضوع جدید دیگر جلوی ارسال را نمی‌گیرد (اگر خالی نشد، دستور جدید
جای متن قبلی می‌نشیند)؛ ویرایشگر Quill در Gemini دیگر با دست‌کاری
مستقیم DOM خراب نمی‌شود؛ اگر ارسال از یک ورودی تایید نشد، ورودی بعدی
امتحان می‌شود.

۰٫۲٫۵ — پاک شدن متن قبلی از کادر ورودی مدل‌ها پیش از شروع موضوع جدید
(و با دکمه «موضوع جدید»)، و لیست کشویی چندانتخابی برای انتخاب مدل‌ها
که در حالت بسته نام مدل‌های انتخاب‌شده را نشان می‌دهد؛ انتخاب مدل بعد
از بررسی آماده‌بودن هم به مناظره می‌رسد.

۰٫۲٫۴ — اصلاح Grok (ارسال پیام)، Copilot (تست نشانه‌ها)، خروجی Word
(زبان فارسی/انگلیسی و حذف کاراکترهای جهت)، دور پیش‌فرض ۱ برای همه
سناریوها، حفظ انتخاب جمع‌بندی‌کننده، دکمه پنجره شناور.

۰٫۱٫۰ — نسخه اول؛ نشانه‌های سایت‌ها بهترین تلاش بر اساس ساختار فعلی
صفحه‌هاست و نیاز به تست زنده با سایت‌های واقعی دارد.

---

<a id="english"></a>

<div align="center">

<img src="icons/icon128.png" width="128" alt="AI Council">

# 🧠 AI Council

### One question. Several AIs. One better answer.

[![version](https://img.shields.io/badge/version-1.1.0-blue)](https://github.com/jabersadeghi2026/ai-debate-extension/releases)
[![Chrome](https://img.shields.io/badge/Chrome-MV3-4285F4?logo=googlechrome&logoColor=white)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![No API key](https://img.shields.io/badge/API%20key-not%20needed-brightgreen)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![Free](https://img.shields.io/badge/price-free-success)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![Languages](https://img.shields.io/badge/lang-fa%20%7C%20en-orange)](https://github.com/jabersadeghi2026/ai-debate-extension)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

[🌐 فارسی](#شورای-هوش-مصنوعی) · [English](#english)

</div>

---

A Chrome extension for **multi-AI debates**: give one topic to several
AIs, pass their answers between them so they challenge each other, and
let one AI write the final synthesis.

No API key, no server — it uses your own logged-in accounts on the AI
websites, and everything stays in your browser.

## ✨ Why AI Council?

- **🧠 Several answers instead of one:** put ChatGPT, Claude, Gemini
  and the rest side by side and see which argument is stronger.
- **⚔️ Real critique, not single answers:** the models read each
  other's answers, challenge them and defend their own — so the weak
  spots of every answer come out.
- **🔑 No API key, no cost:** it works with the free accounts you
  already have. No middleman server, no subscription.
- **📝 A complete Word report:** the question, every answer round by
  round, the path to the conclusion and the final synthesis — ready to
  present or file away.
- **🌐 Persian and English:** the UI, the debate prompts and the Word
  report are bilingual.

## 📸 A look at the extension

Side panel with the fact-checking scenario and the model picker:

![Extension panel — fact-checking scenario and model picker](screenshots/panel-factcheck.png)

Panel with the question "Knowledge or wealth?" and Gemini as the synthesiser:

![Extension panel — question and synthesiser](screenshots/panel-topic.png)

Tiled windows of the model sites (ChatGPT and Claude) side by side:

![Tiled ChatGPT and Claude windows](screenshots/tiled-windows.png)

## 🚀 Features

- **📄 Standalone HTML report:** one self-contained HTML file with the same content as the Word report — for colleagues without Word; opens straight in the browser.
- **✏️ Edit an answer by hand:** if a model's answer comes back broken or incomplete, fix the text yourself before it reaches the synthesiser; edited answers are marked in the reports.
- **🚫 Exclude from synthesis:** drop a model's weak answers from the transcript the synthesiser sees — without restarting the debate.
- **⚡ One-shot mode:** independent answers + synthesis only, no critique rounds — for when you are in a hurry or do not want to spend free quota (respond rounds = 0).
- **📊 Comparison table in the synthesis:** the synthesiser compares the models' positions in a table (Model | Position | Main reason); can be turned off in Output settings.
- **⏱️ Per-answer stats:** duration and character count of every answer, in the live monitor and in all reports.
- **🔁 Automatic retry:** if a model errors, it is retried once automatically (toggle in Output settings).
- **🕘 Ask again from history:** bring a past debate's question back into the form with the same setup, ready to start again.
- **🔍 Short-answer filter threshold:** the minimum answer length that counts as an answer is adjustable (default 30 chars), so a genuinely short answer is not lost.
- **⚡ Quick presets:** four ready-made combinations (technical decision, fact check, quick brainstorm, deep analysis) in one click — and save your own.
- **🔁 Re-run with other models:** the same question and scenario, with different models — for a direct comparison.
- **⏸️ Manual pause:** pause mid-debate, read the answers, then resume from the same point.
- **📏 Answer-length control:** short / medium / long — free-plan limits last longer.
- **💾 Full backup:** all settings, scenarios, selectors, presets and history in one JSON file; restore on this Chrome or another one.
- **📝 Markdown export:** the full report as Markdown, ready to paste into GitHub and Notion.
- **📊 Pre-start usage estimate:** see roughly how many characters in how many messages will be sent, before you start.
- **🕘 Debate history:** the last 10 debates are kept. View any of
  them read-only, download its Word report again, or delete it.
- **🔔 Debate finished notification:** a Chrome notification with
  the question arrives when a debate ends (switch it off in Output
  settings).
- **🩺 One-click health check for all models:** all 11 models are
  probed with one button, and each result lands in the table as soon
  as it is ready.
- **🔄 Resume an interrupted debate:** if Chrome closes mid-debate,
  continue from the same round. Answers already collected are not
  asked again.
- **🪄 Automatic selector fix:** if a site changed its layout, the
  extension searches the live page for the message box and the send
  button and fixes the settings itself.
- **📋 Copy transcript and download JSON:** copy the full debate text
  or save it as JSON.
- **🪟 Floating window:** pop the panel out of the browser sidebar
  and keep it floating. Only one panel stays open.
- **✅ Readiness check:** before starting, every model is checked
  for an open tab, a logged-in account and a working message box.
  A debate starts only with the models that are ready.
- **🗳️ Synthesis by vote:** pick the synthesiser by hand, or let the
  participants vote for the best answer. The synthesiser can be a
  model outside the debate.
- **📝 Word report and print:** a complete, printable report — Persian
  RTL with the B Nazanin font, English LTR with Calibri.

## 🤖 The AIs

Pick 2 to 4 models per debate:

| Model | Role in the debate |
|---|---|
| ChatGPT | Participant and synthesiser |
| Claude | Participant and synthesiser |
| Gemini | Participant and synthesiser |
| DeepSeek | Participant and synthesiser |
| Grok | Participant and synthesiser |
| Perplexity | Participant and **fact-checker** (has web search) |
| Copilot | Participant and synthesiser |
| Meta AI | Participant and synthesiser |
| Mistral (Le Chat) | Participant and synthesiser |
| Qwen | Participant and synthesiser |
| Kimi | Participant and synthesiser |

## 🎭 Scenarios

Every scenario is a ready-made path for a debate. All of its settings
(round count, the prompt text of each round, the synthesiser, anonymous
or named critique, output format) are visible, editable and saved.
The default round count is 1 for every scenario, and you can change it
per run.

| Scenario | Best for | Example |
|---|---|---|
| 💡 **Brainstorming** | When you want many diverse ideas | "What ideas are there to cut home energy use?" |
| ⚔️ **Critique** | When you have one answer and want it tested | "Furnace optimisation or solar panels?" |
| 🔬 **Deep analysis** | Complex topics where a shallow answer is not enough | "Pros and cons of solar power for a factory?" |
| 🔍 **Fact-checking** | When you want to test whether a claim is true | "Is daily coffee bad for heart health?" |
| ✏️ **Custom scenario** | Build from scratch, with JSON export and import | Scenarios can be duplicated to make a new one |

The synthesiser can be picked by hand or left automatic. In automatic
mode the participants vote for the best answer of the last round, and
the winner writes the synthesis. The synthesiser can be a model
outside the debate.

## 👥 Who it is for

Anyone with free accounts on AI sites who wants several answers
compared instead of one — no API key, no server.

- **🎓 Students and researchers:** compare explanations and views,
  check claims, find ideas for papers and theses.
- **🔧 Engineers and technical specialists:** weigh technical options
  against each other (for example furnace optimisation versus solar
  panels) and find the weak spots of a plan before building it.
- **📊 Managers and analysts:** get options with pros, cons and
  arguments for and against, before deciding.
- **✍️ Writers and content creators:** brainstorm fresh angles,
  critique drafts and find holes in an argument.
- **🔎 Any curious user:** when you have a question and want to see
  how different AIs answer it differently, and which argument is
  stronger.

## 🌐 Languages (Persian and English)

The UI is bilingual, Persian (default, RTL) and English (LTR).

- **Switch the UI language:** from the menu (☰ button) — فارسی /
  English. It applies at once, without a reload, and stays saved.
- **Debate and report language:** in "Output settings" — "Same as the
  UI language" (default), "فارسی" or "English". The scenario prompts
  sent to the AIs, the Word report and the print view are built in
  that language. A Persian report is RTL with the B Nazanin font; an
  English report is LTR with Calibri.
- **Edit scenarios in both languages:** in the scenario editor, the
  "Text language" button switches between the Persian and English
  texts. Both versions are saved in the same scenario.

## ⬇️ Install (without the Chrome Web Store)

Repo ZIP (latest `main`): [Download the ZIP](https://github.com/jabersadeghi2026/ai-debate-extension/archive/refs/heads/main.zip)

1. Download this repo (or `git clone` it).
2. In Chrome, go to `chrome://extensions`.
3. Turn on "Developer mode".
4. Click "Load unpacked" and select this repo folder.
5. Click the extension icon to open the side panel.
6. Log in on the AI sites you want to take part, with your own accounts.

> Publishing on the Edge store (free) is on its way. For now, install
> from this repo.

## 🚀 How to use

1. Write your question, pick a scenario and the models.
2. Click "Start readiness check". For every model the extension checks
   that a tab is open, you are logged in and the message box is active.
3. When all are green, click "Start debate". The model sites open as
   tiled windows (2 models side by side, 3 models in three columns,
   4 models in two rows of two) and the live monitor in the side panel
   shows the state of every model.
4. After the final synthesis, "Download Word" builds the complete
   debate report (question, answers, path to the conclusion, synthesis,
   appendix) as a real Word file. "Print" opens the same report for
   printing.

## 💡 Things to know

- **Selectors:** the extension finds the send button and the answers
  on each site with CSS selectors. Sites sometimes change their
  layout. From the "AIs and selectors" menu you can test the selectors
  and edit them in advanced mode. If a test fails, "Auto-fix" searches
  the live page for the selectors and fixes the settings itself.
  Small changes are fixed from the settings; a full site redesign
  needs a code update.
- **Free-account limits:** free accounts have limits (Claude in
  particular). If a model stops mid-debate, use "Retry" or "Skip".
- **Log:** the "Activity log" menu shows every step with its time.
  "Download error report" gives you the full log as a file.

## 🆕 What is new in 0.2.8

- 🕘 **Debate history** — the last 10 debates, with view, Word
  re-download and delete.
- 🔔 **Debate finished notification** — a Chrome notification with
  the question, switchable off in Output settings.
- 🩺 **One-click health check for all 11 models** — each result lands
  in the table as soon as it is ready.
- 🔄 **Resume an interrupted debate** — after Chrome closes, continue
  from the same round.
- 🪄 **Automatic selector fix** — trial-and-error discovery on the
  live site page.
- 📋 **Copy transcript and download JSON** — in the result section.

## 🛠️ Building the Word file

The Word file is built with the open-source `docx` library, bundled
inside the extension itself (`vendor/docx.bundle.js`). Fully offline,
no network calls. To rebuild the bundle:

```sh
cd build
npm install
npx esbuild bundle-entry.js --bundle --format=iife --minify --outfile=../vendor/docx.bundle.js
```

## 🗂️ Code structure

- `manifest.json` — Manifest V3
- `background.js` — debate coordination (readiness, rounds, voting, synthesis)
- `content.js` — running prompts inside each site page
- `adapters.js` — the selectors of each site (10 adapters)
- `scenarios.js` — scenarios and prompt building
- `i18n.js` — the Persian and English dictionaries (fa/en) and the
  translate helpers; the side panel, the print page and the service
  worker use them
- `sidepanel.*` — the side panel (user interface)
- `export.js` — building the Word file and the print HTML
- `print.html` / `print.js` — the print view
- `vendor/docx.bundle.js` — the Word library (bundled, offline)
- `build/` — build tooling (npm); its `node_modules` are not in git

The full architecture, the debate flow, the message protocol and how
to add a model or a scenario are in
[`ARCHITECTURE.md`](ARCHITECTURE.md).

## 🤝 Contributing

This project is open source, and your contribution makes it better:

- ⭐ If it helps you, **star** the repo. Being seen helps others too.
- 🐞 Found a bug or have an idea? Open an **Issue**.
- 🔧 Want to add a model or a feature? "Adding a new AI" in
  [`ARCHITECTURE.md`](ARCHITECTURE.md) shows how. Send a Pull Request.
- 🌐 Translations and text improvements count as contributions too.

## ❓ FAQ

**Does it need an API key?**
No. The extension works with your own logged-in accounts on the AI
sites. There is no API key and no middleman server.

**Is it free?**
Yes, completely free — the extension itself, and using it with the
free accounts on the sites.

**What if a site changes its layout?**
Run "Test selectors" first. If it fails, "Auto-fix" searches the live
page for the fresh selectors and fixes the settings.

**What happens to a half-finished debate?**
If Chrome closes or the worker restarts, a "Resume interrupted
debate" banner appears and the debate continues from the same round.

**Why is one model's answer short or empty?**
Its free-account limit may be used up, or that site's answer selector
may have changed. Try "Retry" or "Auto-fix".

**Is it on the Chrome Web Store?**
No. The Chrome Web Store asks for a paid registration. Publishing on
the Edge store (free) is on its way.

## 🔒 Privacy

There is no server and no data leaves your browser. Debates, settings
and history live only in your own `chrome.storage.local`. The full
privacy policy: [Persian](docs/privacy-policy-fa.md) ·
[English](docs/privacy-policy.md).

## 👤 Creator

Built by **[Jaber Sadeghi](https://github.com/jabersadeghi2026)**.
If you have an idea or a suggestion, open an Issue.

## 📜 License

This project is released under the MIT License; see [LICENSE](LICENSE).

## 📦 Versions

### 1.1.0
- Standalone HTML report for sharing with colleagues
- Manual answer editing before synthesis (marked as edited in reports)
- Exclude a model from synthesis (answers stay in the full report)
- One-shot mode (respond rounds = 0)
- Comparison table in the synthesis (can be turned off)
- Per-answer stats (time and characters) in the monitor and reports
- Automatic retry, capped at once (off by default)
- Ask a history question again
- Configurable short-answer filter threshold (default 30 chars)

### 1.0.0 — first stable release
- Quick presets (4 built-ins + save your own)
- Re-run with other models (same question and scenario)
- Manual pause mid-debate, resume from the same point
- Answer-length control (short / medium / long)
- Full backup and restore (settings, scenarios, selectors, presets, history in one JSON)
- Markdown export alongside Word and JSON
- Pre-start usage estimate (characters and message count)
- Kimi as the 11th model (selectors are provisional; use Auto-fix on the live page)

- **0.2.8** — Debate history (last 10, view / Word re-download /
  delete); debate finished notification; one-click health check for
  all 11 models; resume an interrupted debate; automatic selector
  fix (trial-and-error discovery on the live page); copy transcript
  and JSON download.
- **0.2.7** — Floating-window button on the main form corner and
  single-panel behaviour.
- **0.2.6** — Fix for the 0.2.5 sending regression (clearing the input
  never blocks sending; Quill-safe clear; next input candidate on
  unconfirmed send).
- **0.2.5** — Input clearing before a new topic and a multi-select
  model dropdown showing the picked names.
- **0.2.4** — Grok send fix, Copilot selector-test fix, Word output
  language and direction fixes, default 1 round for all scenarios,
  synthesiser pick kept, floating window.
- **0.1.0** — First version. Site selectors are a best effort on the
  current page layouts and need live testing against the real sites.
