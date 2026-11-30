/* i18n.js — bilingual UI strings (fa/en) + language helpers.
 *
 * Classic script: global `I18N` in the browser and in the service worker
 * (importScripts), module.exports in Node (for tests).
 *
 * Every user-visible string in the extension lives here, keyed by a stable
 * ID, in both languages. Product/format proper nouns (ChatGPT, Claude,
 * Gemini, DeepSeek, Grok, Perplexity, Copilot, Meta AI, Mistral, Qwen,
 * Word, JSON, API) are identical in both languages.
 *
 * t(lang, key, vars): looks the key up in `lang`, falls back to fa, and
 * returns the key itself when it exists in neither language (so a missing
 * translation never crashes the UI — it shows the key instead).
 * Placeholders in values are {name} style and are replaced from `vars`.
 */
(function (root) {
  'use strict';

  var STRINGS = {
    fa: {
      'app.name': 'شورای هوش مصنوعی',
      'app.version': '۰٫۲٫۵',
      'app.tagline': 'یک موضوع را به چند هوش مصنوعی می‌دهد، جواب‌ها را بین آن‌ها رد و بدل می‌کند تا نقد کنند، و یک هوش مصنوعی جمع‌بندی نهایی را می‌نویسد. بدون کلید API و بدون سرور؛ با اکانت‌های لاگین‌کرده خودتان در سایت هوش مصنوعی‌ها.',
      'app.aboutNote': 'نشانه‌های هر سایت بهترین تلاش بر اساس ساختار فعلی صفحه‌هاست و ممکن است با تغییر ظاهر سایت‌ها نیاز به تست و اصلاح داشته باشد.',

      'menu.title': 'منو',
      'menu.close': 'بستن',
      'menu.scenarios': 'سناریوها',
      'menu.adapters': 'هوش مصنوعی‌ها و نشانه‌ها',
      'menu.output': 'تنظیمات خروجی',
      'menu.log': 'لاگ فعالیت',
      'menu.about': 'درباره',
      'menu.popout': 'پنجره شناور',
      'menu.language': 'زبان',

      'main.questionLabel': 'سوال یا موضوع',
      'main.questionPlaceholder': 'مثلاً: برای کاهش هزینه انرژی در یک کارخانه فولاد، کدام راه بهتر است: بهینه‌سازی کوره یا نصب پنل خورشیدی؟',
      'main.scenarioLabel': 'سناریو',
      'main.roundsLabel': 'تعداد دورهای پاسخ (فقط همین اجرا)',
      'main.roundsPlaceholder': 'پیش‌فرض سناریو',
      'main.aiLabel': 'هوش مصنوعی‌ها',
      'main.aiSelected': '{n} انتخاب شده',
      'main.aiNoneSelected': 'مدل‌ها را انتخاب کنید',
      'main.aiSelectedNames': '{n} مدل انتخاب شده: {names}، …',
      'main.aiHint': 'حداقل ۲ و حداکثر ۴ مدل انتخاب کنید.',
      'main.synthLabel': 'جمع‌بندی‌کننده',
      'main.synthAuto': 'خودکار (رأی‌گیری بین شرکت‌کننده‌ها)',
      'main.synthHelp': '«خودکار» یعنی شرکت‌کننده‌ها به بهترین جواب دور آخر رأی می‌دهند؛ اگر رأی‌گیری نشد، جمع‌بندی‌کننده پیش‌فرض از تنظیمات استفاده می‌شود. جمع‌بندی‌کننده می‌تواند مدلی بیرون از مناظره هم باشد.',
      'main.startCheck': 'شروع بررسی آماده‌بودن',
      'main.checking': 'در حال بررسی…',
      'main.running': 'مناظره در حال اجراست…',
      'main.preflightTitle': 'آماده‌بودن مدل‌ها',
      'main.begin': 'شروع مناظره',
      'main.beginReady': 'شروع با مدل‌های آماده',
      'main.recheck': 'دوباره چک کن',
      'main.monitorTitle': 'مانیتور زنده',
      'main.stop': 'توقف',
      'main.resultTitle': 'جمع‌بندی نهایی',
      'main.downloadWord': 'دانلود Word',
      'main.print': 'چاپ',
      'main.downloadLog': 'دانلود گزارش خطا',
      'main.closeWindows': 'بستن پنجره‌های مناظره',
      'main.retrySynth': 'تلاش دوباره برای جمع‌بندی',
      'main.newTopic': 'موضوع جدید',
      'main.newTopicReady': 'آماده سوال جدید',
      'main.resetConfirm': 'مناظره قبلی و رونوشت آن پاک می‌شود. اگر فایل Word را دانلود نکرده‌اید، اول دانلود کنید. ادامه می‌دهید؟',
      'main.resetConfirmYes': 'بله، موضوع جدید',
      'main.resetConfirmNo': 'لغو',
      'main.resetFailed': 'شروع موضوع جدید ناموفق بود.',
      'main.noReply': 'پاسخی نرسید',
      'main.noQuestion': 'سوال را بنویسید.',
      'main.minAIs': 'حداقل ۲ هوش مصنوعی انتخاب کنید.',
      'main.startFailed': 'شروع ناموفق بود.',
      'main.beginFailed': 'شروع مناظره ناموفق بود.',
      'main.popoutFailed': 'باز کردن پنجره شناور ناموفق بود.',
      'main.recheckFailed': 'بررسی دوباره ناموفق بود.',
      'main.retryFailed': 'تلاش دوباره ناموفق بود.',
      'main.synthFailed': 'جمع‌بندی ناموفق: {error}',
      'main.synthBy': 'نوشته شده توسط {name} ({mode})',
      'main.synthModeAuto': 'خودکار',
      'main.synthModeManual': 'دستی',
      'main.synthMissing': 'جمع‌بندی نوشته نشد',
      'main.docxLibMissing': 'کتابخانه Word بارگذاری نشده است؛ صفحه را ببندید و دوباره باز کنید.',
      'main.docxFailed': 'ساخت فایل Word ناموفق بود: {error}',
      'main.logTitle': 'گزارش مناظره — شورای هوش مصنوعی',
      'main.logQuestion': 'سوال: {question}',
      'main.typingChars': 'در حال نوشتن… ({chars} نویسه)',
      'main.errorPrefix': 'خطا: {error}',
      'main.noSnippet': '—',
      'main.retry': 'دوباره تلاش کن',
      'main.skip': 'رد شو',
      'main.forceDone': 'اجباری تمام‌شده اعلام کن',
      'main.readyOk': 'آماده است',
      'main.readyNotOk': 'آماده نیست: {error}',
      'main.readyUnknown': 'نامشخص',
      'main.scenarioDescSuffix': ' — دورهای پاسخ پیش‌فرض: {n}',
      'main.customSuffix': ' (شخصی)',

      'status.waiting': 'در انتظار',
      'status.typing': 'در حال نوشتن',
      'status.done': 'تمام شد',
      'status.error': 'خطا',
      'status.skipped': 'رد شد',
      'status.dropped': 'کنار گذاشته شد',

      'scenario.title': 'سناریوها',
      'scenario.new': 'سناریوی جدید',
      'scenario.duplicate': 'کپی',
      'scenario.delete': 'حذف',
      'scenario.name': 'نام',
      'scenario.desc': 'توضیح',
      'scenario.rounds': 'تعداد دورهای پاسخ (پیش‌فرض)',
      'scenario.anonymous': 'نقد ناشناس (اسم مدل‌ها در نقدها دیده نشود)',
      'scenario.outputFormat': 'قالب خروجی جمع‌بندی',
      'scenario.opening': 'متن دستور دور اول',
      'scenario.respondFirst': 'متن دستور دور پاسخ — اولین دور',
      'scenario.respondRest': 'متن دستور دور پاسخ — دورهای بعد',
      'scenario.synthesis': 'متن دستور جمع‌بندی',
      'scenario.placeholders': 'جایگاه‌ها: {question} سوال، {own} جواب خود مدل، {others} جواب بقیه، {transcript} متن کامل مناظره.',
      'scenario.save': 'ذخیره',
      'scenario.reset': 'بازگشت به پیش‌فرض',
      'scenario.export': 'خروجی JSON',
      'scenario.import': 'ورودی JSON',
      'scenario.saved': 'ذخیره شد.',
      'scenario.resetDone': 'به پیش‌فرض برگشت.',
      'scenario.imported': 'وارد شد.',
      'scenario.invalidFile': 'فایل معتبر نیست',
      'scenario.readError': 'خطا در خواندن فایل: {error}',
      'scenario.errorPrefix': 'خطا: {error}',
      'scenario.deleteBuiltin': 'سناریوی پیش‌فرض را نمی‌توان حذف کرد؛ با «بازگشت به پیش‌فرض» برمی‌گردد.',
      'scenario.promptLang': 'زبان متن‌ها',
      'scenario.outputInstructions': 'دستورالعمل خروجی',
      'scenario.outputInstructionsHelp': 'این دستورالعمل به پرامپت‌های مناظره اضافه می‌شود (دور اول، دورهای پاسخ و جمع‌بندی)؛ به رأی‌گیری اضافه نمی‌شود. اگر خالی باشد، چیزی اضافه نمی‌شود.',
      'scenario.outputReset': 'بازنشانی دستورالعمل به پیش‌فرض',
      'scenario.newName': 'سناریوی شخصی',
      'scenario.copySuffix': ' (کپی)',

      'adapter.title': 'هوش مصنوعی‌ها و نشانه‌ها',
      'adapter.advanced': 'حالت پیشرفته',
      'adapter.simple': 'حالت ساده',
      'adapter.test': 'تست نشانه‌ها',
      'adapter.reset': 'بازگشت به پیش‌فرض',
      'adapter.help': 'حالت ساده: فقط تست و بازگشت به پیش‌فرض. حالت پیشرفته: ویرایش مستقیم نشانه‌ها (هر خط یک نشانه CSS). اگر سایت ظاهرش را عوض کرده باشد، تغییرهای کوچک از اینجا درست می‌شود؛ بازطراحی کامل نیاز به آپدیت کد دارد.',
      'adapter.save': 'ذخیره نشانه‌ها',
      'adapter.saved': 'ذخیره شد. تغییرها از مناظره بعدی اعمال می‌شود.',
      'adapter.resetDone': 'نشانه‌ها به پیش‌فرض برگشت.',
      'adapter.nothingToSave': 'در حالت ساده چیزی برای ذخیره نیست؛ برای ویرایش به حالت پیشرفته بروید.',
      'adapter.testFailed': 'تست ناموفق: {error}',
      'adapter.found': 'پیدا شد — {selector} ({count})',
      'adapter.notFound': 'پیدا نشد',
      'adapter.fallbackLabel': 'جایگزین عمومی کادر پیام: {result}',
      'adapter.foundShort': 'پیدا شد',
      'adapter.selectorsCount': '{n} نشانه',
      'adapter.field.input': 'کادر پیام',
      'adapter.field.sendButton': 'دکمه ارسال',
      'adapter.field.stopButton': 'دکمه توقف',
      'adapter.field.answerItem': 'پیام‌های جواب',
      'adapter.field.answerContainer': 'ظرف گفت‌وگو',
      'adapter.field.loginOut': 'نشانه خروج از حساب',
      'adapter.field.loginText': 'متن‌های دکمه ورود',
      'adapter.field.errorTexts': 'متن‌های خطا',

      'output.title': 'تنظیمات خروجی',
      'output.font': 'فونت فایل Word',
      'output.defaultSynth': 'جمع‌بندی‌کننده پیش‌فرض (وقتی رأی‌گیری نشد)',
      'output.chunk': 'حداکثر نویسه هر بخش متن مناظره برای جمع‌بندی‌کننده بیرونی',
      'output.debateLang': 'زبان مناظره و گزارش',
      'output.debateLangUi': 'همان زبان رابط کاربری',
      'output.debateLangFa': 'فارسی',
      'output.debateLangEn': 'English',
      'output.save': 'ذخیره',
      'output.saved': 'ذخیره شد.',

      'log.title': 'لاگ فعالیت',
      'log.download': 'دانلود گزارش خطا',

      'about.title': 'درباره',
      'about.heading': '{name} — نسخه {version}',
      'about.creator': 'سازنده',
      'about.creatorName': 'جابر صادقی',

      'print.title': 'گزارش مناظره — چاپ',
      'print.printBtn': 'چاپ',
      'print.loading': 'در حال بارگذاری گزارش…',
      'print.noDebate': 'مناظره‌ای برای نمایش نیست.',

      'report.title': 'گزارش مناظره چند هوش مصنوعی',
      'report.question': 'سوال: {text}',
      'report.datetime': 'تاریخ و ساعت: {text}',
      'report.scenario': 'سناریو: {text}',
      'report.participants': 'شرکت‌کننده‌ها: {text}',
      'report.rounds': 'تعداد دورها: {n}',
      'report.noAnswer': 'جوابی ثبت نشد.',
      'report.errorSuffix': ' — خطا: {error}',
      'report.traceBrainstorm': 'مسیر رسیدن به نتیجه — ترکیب ایده‌ها',
      'report.traceFactcheck': 'مسیر رسیدن به نتیجه — جدول راستی‌آزمایی ادعاها',
      'report.traceFactcheckEmpty': 'مسیر رسیدن به نتیجه — راستی‌آزمایی',
      'report.traceFactcheckEmptyText': 'جدول ادعاها از جواب‌ها استخراج نشد؛ متن کامل دورهای راستی‌آزمایی در بخش دورها آمده است.',
      'report.traceDeep': 'مسیر رسیدن به نتیجه — فرض‌های به چالش کشیده‌شده',
      'report.traceDeepEmptyText': 'فرض مشخصی با قالب «فرض:» در جواب‌ها پیدا نشد؛ متن کامل دورها در بخش دورها آمده است.',
      'report.traceCritique': 'مسیر رسیدن به نتیجه — استدلال‌ها',
      'report.traceCritiqueFallback': 'مسیر رسیدن به نتیجه — مواضع نهایی',
      'report.keptHeading': 'استدلال‌های باقی‌مانده',
      'report.droppedHeading': 'استدلال‌های ردشده',
      'report.roundSummary': 'خلاصه دورها:',
      'report.synthTitle': 'جمع‌بندی نهایی',
      'report.synthBy': 'نوشته شده توسط {name} ({mode})',
      'report.synthMissing': 'جمع‌بندی نوشته نشد',
      'report.appendixTitle': 'پیوست — زمان و وضعیت هر مدل',
      'report.headersBrainstorm.0': 'هوش مصنوعی',
      'report.headersBrainstorm.1': 'ایده‌های دور اول',
      'report.headersBrainstorm.2': 'ایده‌های دور پاسخ',
      'report.headersFactcheck.0': 'ادعا',
      'report.headersFactcheck.1': 'وضعیت',
      'report.headersFactcheck.2': 'منبع',
      'report.headersDeep.0': 'هوش مصنوعی',
      'report.headersDeep.1': 'فرض به چالش کشیده‌شده',
      'report.headersCritiqueFallback.0': 'هوش مصنوعی',
      'report.headersCritiqueFallback.1': 'موضع نهایی',
      'report.summaryHeader.0': 'دور',
      'report.summaryHeader.1': 'جواب‌های موفق',
      'report.summaryHeader.2': 'زمان (ثانیه)',
      'report.appendixHeader.0': 'دور',
      'report.appendixHeader.1': 'هوش مصنوعی',
      'report.appendixHeader.2': 'وضعیت',
      'report.appendixHeader.3': 'نویسه',
      'report.appendixHeader.4': 'زمان (ثانیه)',
      'report.of': '{a} از {b}',
      'report.seconds': '{n} ثانیه',
      'report.roundFallback': 'دور {n}',

      'err.timeout': 'پاسخ نرسید (پایان زمان)',
      'err.aborted': 'متوقف شد',
      'err.no-input': 'کادر پیام پیدا نشد',
      'err.send-failed': 'پیام ارسال نشد',
      'err.input-not-cleared': 'کادر پیام خالی نشد',
      'err.wrong-tab': 'تب روی صفحه دیگری است: {url}',
      'err.internal': 'خطای داخلی: {msg}',
      'err.unsupported-site': 'این سایت پشتیبانی نمی‌شود',
      'err.not-logged-in': 'لاگین انجام نشده',
      'err.no-input-box': 'کادر پیام پیدا نشد',
      'err.no-response': 'پاسخ از صفحه نرسید',
      'err.tab-not-open': 'تب باز نشد',
      'err.not-connected': 'به صفحه وصل نشد',
      'err.minAIs': 'حداقل ۲ هوش مصنوعی انتخاب کنید',
      'err.noQuestion': 'سوال را بنویسید',
      'err.noDebate': 'مناظره‌ای شروع نشده است',
      'err.resetNeedsConfirm': 'پاک کردن مناظره تمام‌شده نیاز به تایید دارد',
      'err.noAnswers': 'هیچ هوش مصنوعی جواب نداد؛ مناظره متوقف شد',
      'err.tooFewReady': 'کمتر از ۲ مدل آماده‌اند',
      'err.notReady': 'این مدل‌ها آماده نیستند: {names}',
      'err.notRunning': 'مناظره‌ای در حال اجرا نیست',
      'err.noPhase': 'دوری در حال اجرا نیست',
      'err.notFinished': 'مناظره‌ای تمام نشده است',
      'err.tabClosed': 'تب این مدل باز نیست',
      'err.synthNotReady': 'جمع‌بندی‌کننده آماده نیست: {error}',
      'err.unknownMessage': 'پیام ناشناخته: {msg}',
      'err.generic': 'خطای داخلی',
      'err.scenario.invalid': 'سناریو معتبر نیست',
      'err.scenario.name': 'نام و شناسه سناریو لازم است',
      'err.scenario.opening': 'متن دستور دور اول لازم است',
      'err.scenario.respond': 'متن دستور دورهای پاسخ لازم است',
      'err.scenario.synthesis': 'متن دستور جمع‌بندی لازم است',
      'err.scenario.rounds': 'تعداد دورها باید بین ۱ تا ۳ باشد',

      'log.openWindow': 'باز کردن پنجره {name}',
      'log.openWindowFailed': 'باز کردن پنجره ناموفق: {error}',
      'log.ready': 'آماده است',
      'log.notReady': 'آماده نیست: {error}',
      'log.phaseStarted': '{label} شروع شد',
      'log.sendMessage': 'ارسال پیام در {label}',
      'log.answerDone': 'جواب کامل شد ({chars} نویسه، {secs} ثانیه)',
      'log.error': 'خطا: {error}',
      'log.phaseDone': '{label} تمام شد — {n} جواب موفق',
      'log.voteStarted': 'رأی‌گیری ناشناس برای انتخاب جمع‌بندی‌کننده شروع شد',
      'log.voteWinner': 'برنده رأی‌گیری: {name}',
      'log.voteNoWinner': 'رأی‌گیری نتیجه‌ای نداشت',
      'log.voteFallback': 'رأی‌گیری ناموفق بود؛ جمع‌بندی‌کننده پیش‌فرض: {name}',
      'log.synthPrepareFailed': 'آماده‌سازی جمع‌بندی‌کننده ناموفق: {error}',
      'log.sendChunk': 'ارسال بخش {i} از {n} متن مناظره به جمع‌بندی‌کننده',
      'log.sendSynthesis': 'ارسال دستور جمع‌بندی نهایی',
      'log.synthDone': 'جمع‌بندی نهایی نوشته شد',
      'log.synthFailed': 'جمع‌بندی ناموفق: {error}',
      'log.debateStarted': 'مناظره شروع شد — سناریو: {scenario}، شرکت‌کننده‌ها: {names}',
      'log.tooFewActive': 'کمتر از ۲ مدل فعال باقی ماند؛ می‌رویم سراغ جمع‌بندی با جواب‌های موجود',
      'log.noNewAnswers': 'این دور جواب تازه‌ای نداشت؛ می‌رویم سراغ جمع‌بندی با جواب‌های موجود',
      'log.noAnswers': 'هیچ هوش مصنوعی جواب نداد؛ مناظره متوقف شد',
      'log.debateDone': 'مناظره تمام شد',
      'log.stoppedByUser': 'مناظره توسط کاربر متوقف شد',
      'log.newTopic': 'موضوع جدید شروع شد',
      'log.clearInputFailed': 'خالی کردن کادر پیام ناموفق بود: {error}',
      'log.retry': 'تلاش دوباره در {label}',
      'log.skipped': 'از ادامه مناظره کنار گذاشته شد',
      'log.forcedDone': 'به صورت اجباری تمام‌شده اعلام شد',

      'vote.promptIntro': 'چند جواب نهایی به یک سوال داده شده است. بهترین جواب را انتخاب کن و فقط عدد آن را بنویس، بدون هیچ توضیح اضافه.',
      'vote.answerSep': '--- جواب {n} ---',
      'chunk.prefix': 'بخش {i} از {n} از متن یک مناظره — فقط بخوان و در جواب فقط بنویس «خواندم»:',
      'phase.opening': 'دور ۱ — جواب مستقل',
      'phase.respond': 'دور {n} — پاسخ و نقد',
      'phase.anonLabel': 'هوش مصنوعی {n}'
    },
    en: {
      'app.name': 'AI Council',
      'app.version': '0.2.5',
      'app.tagline': 'Give one topic to several AIs, pass their answers between them so they can challenge each other, and let one AI write the final synthesis. No API keys and no server — it uses your own logged-in accounts on the AI sites.',
      'app.aboutNote': 'Each site’s selectors are a best effort based on the current page structure; if a site changes its layout they may need testing and fixing.',

      'menu.title': 'Menu',
      'menu.close': 'Close',
      'menu.scenarios': 'Scenarios',
      'menu.adapters': 'AI models & selectors',
      'menu.output': 'Output settings',
      'menu.log': 'Activity log',
      'menu.about': 'About',
      'menu.popout': 'Floating window',
      'menu.language': 'Language',

      'main.questionLabel': 'Question or topic',
      'main.questionPlaceholder': 'e.g. For cutting energy costs in a steel plant, which is better: optimising the furnace or installing solar panels?',
      'main.scenarioLabel': 'Scenario',
      'main.roundsLabel': 'Response rounds (this run only)',
      'main.roundsPlaceholder': 'Scenario default',
      'main.aiLabel': 'AI models',
      'main.aiSelected': '{n} selected',
      'main.aiNoneSelected': 'Choose models',
      'main.aiSelectedNames': '{n} models selected: {names}, …',
      'main.aiHint': 'Choose at least 2 and at most 4 models.',
      'main.synthLabel': 'Synthesiser',
      'main.synthAuto': 'Automatic (participants vote)',
      'main.synthHelp': '"Automatic" means the participants vote for the best final-round answer; if voting fails, the default synthesiser from settings is used. The synthesiser can also be a model outside the debate.',
      'main.startCheck': 'Check readiness',
      'main.checking': 'Checking…',
      'main.running': 'Debate in progress…',
      'main.preflightTitle': 'Model readiness',
      'main.begin': 'Start debate',
      'main.beginReady': 'Start with ready models',
      'main.recheck': 'Check again',
      'main.monitorTitle': 'Live monitor',
      'main.stop': 'Stop',
      'main.resultTitle': 'Final synthesis',
      'main.downloadWord': 'Download Word',
      'main.print': 'Print',
      'main.downloadLog': 'Download error report',
      'main.closeWindows': 'Close debate windows',
      'main.retrySynth': 'Retry synthesis',
      'main.newTopic': 'New topic',
      'main.newTopicReady': 'Ready for a new question',
      'main.resetConfirm': 'The previous debate and its transcript will be cleared. If you have not downloaded the Word file yet, download it first. Continue?',
      'main.resetConfirmYes': 'Yes, new topic',
      'main.resetConfirmNo': 'Cancel',
      'main.resetFailed': 'Starting a new topic failed.',
      'main.noReply': 'No reply received',
      'main.noQuestion': 'Write a question.',
      'main.minAIs': 'Choose at least 2 AI models.',
      'main.startFailed': 'Could not start.',
      'main.beginFailed': 'Could not start the debate.',
      'main.popoutFailed': 'Could not open the floating window.',
      'main.recheckFailed': 'Could not check again.',
      'main.retryFailed': 'Retry failed.',
      'main.synthFailed': 'Synthesis failed: {error}',
      'main.synthBy': 'Written by {name} ({mode})',
      'main.synthModeAuto': 'Automatic',
      'main.synthModeManual': 'Manual',
      'main.synthMissing': 'No synthesis was written',
      'main.docxLibMissing': 'The Word library did not load; close and reopen the panel.',
      'main.docxFailed': 'Could not build the Word file: {error}',
      'main.logTitle': 'Debate report — AI Council',
      'main.logQuestion': 'Question: {question}',
      'main.typingChars': 'Typing… ({chars} chars)',
      'main.errorPrefix': 'Error: {error}',
      'main.noSnippet': '—',
      'main.retry': 'Retry',
      'main.skip': 'Skip',
      'main.forceDone': 'Mark as done',
      'main.readyOk': 'Ready',
      'main.readyNotOk': 'Not ready: {error}',
      'main.readyUnknown': 'Unknown',
      'main.scenarioDescSuffix': ' — Default response rounds: {n}',
      'main.customSuffix': ' (custom)',

      'status.waiting': 'Waiting',
      'status.typing': 'Typing',
      'status.done': 'Done',
      'status.error': 'Error',
      'status.skipped': 'Skipped',
      'status.dropped': 'Dropped',

      'scenario.title': 'Scenarios',
      'scenario.new': 'New scenario',
      'scenario.duplicate': 'Duplicate',
      'scenario.delete': 'Delete',
      'scenario.name': 'Name',
      'scenario.desc': 'Description',
      'scenario.rounds': 'Response rounds (default)',
      'scenario.anonymous': 'Anonymous critique (model names hidden in critiques)',
      'scenario.outputFormat': 'Synthesis output format',
      'scenario.opening': 'Opening-round prompt',
      'scenario.respondFirst': 'Response prompt — first round',
      'scenario.respondRest': 'Response prompt — later rounds',
      'scenario.synthesis': 'Synthesis prompt',
      'scenario.placeholders': 'Placeholders: {question} question, {own} the model’s own answer, {others} the other models’ answers, {transcript} full debate transcript.',
      'scenario.save': 'Save',
      'scenario.reset': 'Reset to defaults',
      'scenario.export': 'Export JSON',
      'scenario.import': 'Import JSON',
      'scenario.saved': 'Saved.',
      'scenario.resetDone': 'Reset to defaults.',
      'scenario.imported': 'Imported.',
      'scenario.invalidFile': 'Invalid file',
      'scenario.readError': 'Error reading file: {error}',
      'scenario.errorPrefix': 'Error: {error}',
      'scenario.deleteBuiltin': 'Built-in scenarios cannot be deleted; use "Reset to defaults" to restore one.',
      'scenario.promptLang': 'Prompt language',
      'scenario.outputInstructions': 'Output instructions',
      'scenario.outputInstructionsHelp': 'These instructions are added to the debate prompts (opening, response rounds and synthesis); not to the vote. If empty, nothing is added.',
      'scenario.outputReset': 'Reset instructions to defaults',
      'scenario.newName': 'Custom scenario',
      'scenario.copySuffix': ' (copy)',

      'adapter.title': 'AI models & selectors',
      'adapter.advanced': 'Advanced mode',
      'adapter.simple': 'Simple mode',
      'adapter.test': 'Test selectors',
      'adapter.reset': 'Reset to defaults',
      'adapter.help': 'Simple mode: test and reset only. Advanced mode: edit selectors directly (one CSS selector per line). If a site has changed its layout, small changes can be fixed here; a full redesign needs a code update.',
      'adapter.save': 'Save selectors',
      'adapter.saved': 'Saved. Changes apply from the next debate.',
      'adapter.resetDone': 'Selectors reset to defaults.',
      'adapter.nothingToSave': 'Nothing to save in simple mode; switch to advanced mode to edit.',
      'adapter.testFailed': 'Test failed: {error}',
      'adapter.found': 'Found — {selector} ({count})',
      'adapter.notFound': 'Not found',
      'adapter.fallbackLabel': 'Generic message-box fallback: {result}',
      'adapter.foundShort': 'Found',
      'adapter.selectorsCount': '{n} selectors',
      'adapter.field.input': 'Message box',
      'adapter.field.sendButton': 'Send button',
      'adapter.field.stopButton': 'Stop button',
      'adapter.field.answerItem': 'Answer messages',
      'adapter.field.answerContainer': 'Chat container',
      'adapter.field.loginOut': 'Logged-out indicator',
      'adapter.field.loginText': 'Log-in button texts',
      'adapter.field.errorTexts': 'Error texts',

      'output.title': 'Output settings',
      'output.font': 'Word file font',
      'output.defaultSynth': 'Default synthesiser (when voting fails)',
      'output.chunk': 'Max characters per transcript chunk for an outside synthesiser',
      'output.debateLang': 'Debate & report language',
      'output.debateLangUi': 'Same as interface language',
      'output.debateLangFa': 'Persian',
      'output.debateLangEn': 'English',
      'output.save': 'Save',
      'output.saved': 'Saved.',

      'log.title': 'Activity log',
      'log.download': 'Download error report',

      'about.title': 'About',
      'about.heading': '{name} — version {version}',
      'about.creator': 'Created by',
      'about.creatorName': 'Jaber Sadeghi',

      'print.title': 'Debate report — Print',
      'print.printBtn': 'Print',
      'print.loading': 'Loading report…',
      'print.noDebate': 'No debate to show.',

      'report.title': 'Multi-AI debate report',
      'report.question': 'Question: {text}',
      'report.datetime': 'Date and time: {text}',
      'report.scenario': 'Scenario: {text}',
      'report.participants': 'Participants: {text}',
      'report.rounds': 'Rounds: {n}',
      'report.noAnswer': 'No answer recorded.',
      'report.errorSuffix': ' — Error: {error}',
      'report.traceBrainstorm': 'How the result was reached — Combining ideas',
      'report.traceFactcheck': 'How the result was reached — Claim verification table',
      'report.traceFactcheckEmpty': 'How the result was reached — Verification',
      'report.traceFactcheckEmptyText': 'No claim table could be extracted from the answers; the full verification rounds are in the rounds section.',
      'report.traceDeep': 'How the result was reached — Challenged assumptions',
      'report.traceDeepEmptyText': 'No assumption in "Assumption:" format was found in the answers; the full rounds are in the rounds section.',
      'report.traceCritique': 'How the result was reached — Arguments',
      'report.traceCritiqueFallback': 'How the result was reached — Final positions',
      'report.keptHeading': 'Remaining arguments',
      'report.droppedHeading': 'Rejected arguments',
      'report.roundSummary': 'Round summary:',
      'report.synthTitle': 'Final synthesis',
      'report.synthBy': 'Written by {name} ({mode})',
      'report.synthMissing': 'No synthesis was written',
      'report.appendixTitle': 'Appendix — Time and status per model',
      'report.headersBrainstorm.0': 'AI',
      'report.headersBrainstorm.1': 'Round 1 ideas',
      'report.headersBrainstorm.2': 'Response-round ideas',
      'report.headersFactcheck.0': 'Claim',
      'report.headersFactcheck.1': 'Status',
      'report.headersFactcheck.2': 'Source',
      'report.headersDeep.0': 'AI',
      'report.headersDeep.1': 'Challenged assumption',
      'report.headersCritiqueFallback.0': 'AI',
      'report.headersCritiqueFallback.1': 'Final position',
      'report.summaryHeader.0': 'Round',
      'report.summaryHeader.1': 'Successful answers',
      'report.summaryHeader.2': 'Time (seconds)',
      'report.appendixHeader.0': 'Round',
      'report.appendixHeader.1': 'AI',
      'report.appendixHeader.2': 'Status',
      'report.appendixHeader.3': 'Characters',
      'report.appendixHeader.4': 'Time (seconds)',
      'report.of': '{a} of {b}',
      'report.seconds': '{n} s',
      'report.roundFallback': 'Round {n}',

      'err.timeout': 'No reply received (timed out)',
      'err.aborted': 'Stopped',
      'err.no-input': 'Message box not found',
      'err.send-failed': 'Message could not be sent',
      'err.input-not-cleared': 'Could not clear the message box',
      'err.wrong-tab': 'The tab is on a different page: {url}',
      'err.internal': 'Internal error: {msg}',
      'err.unsupported-site': 'This site is not supported',
      'err.not-logged-in': 'Not logged in',
      'err.no-input-box': 'Message box not found',
      'err.no-response': 'No reply from the page',
      'err.tab-not-open': 'Tab did not open',
      'err.not-connected': 'Could not connect to the page',
      'err.minAIs': 'Choose at least 2 AI models',
      'err.noQuestion': 'Write a question',
      'err.noDebate': 'No debate has started',
      'err.resetNeedsConfirm': 'Clearing a finished debate needs confirmation',
      'err.noAnswers': 'No AI answered; the debate was stopped',
      'err.tooFewReady': 'Fewer than 2 models are ready',
      'err.notReady': 'These models are not ready: {names}',
      'err.notRunning': 'No debate is running',
      'err.noPhase': 'No round is running',
      'err.notFinished': 'No debate has finished',
      'err.tabClosed': 'This model’s tab is not open',
      'err.synthNotReady': 'Synthesiser is not ready: {error}',
      'err.unknownMessage': 'Unknown message: {msg}',
      'err.generic': 'Internal error',
      'err.scenario.invalid': 'Scenario is not valid',
      'err.scenario.name': 'Scenario name and ID are required',
      'err.scenario.opening': 'Opening-round prompt is required',
      'err.scenario.respond': 'Response-round prompts are required',
      'err.scenario.synthesis': 'Synthesis prompt is required',
      'err.scenario.rounds': 'Round count must be between 1 and 3',

      'log.openWindow': 'Opening window: {name}',
      'log.openWindowFailed': 'Could not open window: {error}',
      'log.ready': 'Ready',
      'log.notReady': 'Not ready: {error}',
      'log.phaseStarted': '{label} started',
      'log.sendMessage': 'Sending message in {label}',
      'log.answerDone': 'Answer complete ({chars} chars, {secs} s)',
      'log.error': 'Error: {error}',
      'log.phaseDone': '{label} finished — {n} successful answers',
      'log.voteStarted': 'Anonymous vote for synthesiser started',
      'log.voteWinner': 'Vote winner: {name}',
      'log.voteNoWinner': 'The vote had no winner',
      'log.voteFallback': 'Voting failed; default synthesiser: {name}',
      'log.synthPrepareFailed': 'Could not prepare synthesiser: {error}',
      'log.sendChunk': 'Sending part {i} of {n} of the debate transcript to the synthesiser',
      'log.sendSynthesis': 'Sending the final synthesis instruction',
      'log.synthDone': 'Final synthesis written',
      'log.synthFailed': 'Synthesis failed: {error}',
      'log.debateStarted': 'Debate started — scenario: {scenario}, participants: {names}',
      'log.tooFewActive': 'Fewer than 2 active models left; moving to synthesis with the answers collected',
      'log.noNewAnswers': 'No new answers this round; moving to synthesis with the answers collected',
      'log.noAnswers': 'No AI answered; debate stopped',
      'log.debateDone': 'Debate finished',
      'log.stoppedByUser': 'Debate stopped by user',
      'log.newTopic': 'New topic started',
      'log.clearInputFailed': 'Could not clear the message box: {error}',
      'log.retry': 'Retrying in {label}',
      'log.skipped': 'Removed from the rest of the debate',
      'log.forcedDone': 'Marked as done manually',

      'vote.promptIntro': 'Several final answers to one question are given below. Choose the best answer and write only its number, with no extra explanation.',
      'vote.answerSep': '--- Answer {n} ---',
      'chunk.prefix': 'Part {i} of {n} of a debate transcript — only read it and reply with just "Read":',
      'phase.opening': 'Round 1 — Independent answers',
      'phase.respond': 'Round {n} — Response and critique',
      'phase.anonLabel': 'AI {n}'
    }
  };

  var DEFAULT_LANG = 'fa';
  var LANGS = ['fa', 'en'];

  function normLang(lang) {
    return lang === 'en' ? 'en' : 'fa';
  }

  function fill(str, vars) {
    var out = String(str == null ? '' : str);
    if (!vars) return out;
    for (var key of Object.keys(vars)) {
      out = out.split('{' + key + '}').join(String(vars[key] == null ? '' : vars[key]));
    }
    return out;
  }

  function t(lang, key, vars) {
    var l = normLang(lang);
    var table = STRINGS[l] || STRINGS.fa;
    var val = table[key];
    if (val === undefined) val = STRINGS.fa[key];
    if (val === undefined) return key;
    return fill(val, vars);
  }

  /* Format a number for the UI language: Persian digits in fa, plain in en. */
  function fmtNum(n, lang) {
    var s = String(n == null ? '' : n);
    if (normLang(lang) !== 'fa') return s;
    return s.replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; });
  }

  function fmtTime(ts, lang) {
    try {
      return new Date(ts).toLocaleTimeString(
        normLang(lang) === 'fa' ? 'fa-IR' : 'en-GB',
        { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      return new Date(ts).toISOString();
    }
  }

  function fmtDateTime(ts, lang) {
    try {
      return new Date(ts).toLocaleString(
        normLang(lang) === 'fa' ? 'fa-IR' : 'en-GB',
        { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) {
      return new Date(ts).toISOString();
    }
  }

  /* Exact Persian error strings produced by content.js / background.js
   * (stored before the UI language was known). In an English UI they are
   * rendered through the matching key instead of showing Persian. */
  var KNOWN_ERRORS = {
    'دکمه ارسال پیدا نشد': 'err.no-input',
    'پیام ارسال نشد': 'err.send-failed',
    'کادر پیام خالی نشد': 'err.input-not-cleared',
    'پاسخ نرسید (پایان زمان)': 'err.timeout',
    'متوقف شد': 'err.aborted',
    'این سایت پشتیبانی نمی‌شود': 'err.unsupported-site',
    'لاگین انجام نشده': 'err.not-logged-in',
    'کادر پیام پیدا نشد': 'err.no-input-box',
    'پاسخ از صفحه نرسید': 'err.no-response',
    'تب باز نشد': 'err.tab-not-open',
    'به صفحه وصل نشد': 'err.not-connected',
    'مناظره‌ای شروع نشده است': 'err.noDebate',
    'کمتر از ۲ مدل آماده‌اند': 'err.tooFewReady',
    'مناظره‌ای در حال اجرا نیست': 'err.notRunning',
    'دوری در حال اجرا نیست': 'err.noPhase',
    'مناظره‌ای تمام نشده است': 'err.notFinished',
    'تب این مدل باز نیست': 'err.tabClosed',
    'هیچ هوش مصنوعی جواب نداد؛ مناظره متوقف شد': 'err.noAnswers',
    'حداقل ۲ هوش مصنوعی انتخاب کنید': 'err.minAIs',
    'سوال را بنویسید': 'err.noQuestion',
    'خطای داخلی': 'err.generic'
  };

  /* Render an error object in the given language. Prefers a machine key
   * ({ errorKey, errorParams }) when present; falls back to the stored
   * human-readable error string (e.g. a site's own message). */
  function errText(errObj, lang) {
    if (!errObj) return '';
    if (typeof errObj === 'string') {
      if (errObj.indexOf('err.') === 0) return t(lang, errObj, {});
      if (KNOWN_ERRORS[errObj]) return t(lang, KNOWN_ERRORS[errObj], {});
      if (errObj.indexOf('خطای داخلی: ') === 0) {
        return t(lang, 'err.internal', { msg: errObj.slice('خطای داخلی: '.length) });
      }
      return errObj;
    }
    if (errObj.errorKey) return t(lang, 'err.' + errObj.errorKey, errObj.errorParams || {});
    if (errObj.error && errObj.error.indexOf('err.') === 0) {
      return t(lang, errObj.error, errObj.errorParams || {});
    }
    var msg = errObj.error || '';
    if (KNOWN_ERRORS[msg]) return t(lang, KNOWN_ERRORS[msg], {});
    if (msg.indexOf('خطای داخلی: ') === 0) {
      return t(lang, 'err.internal', { msg: msg.slice('خطای داخلی: '.length) });
    }
    return msg;
  }

  function applyDocLang(lang) {
    if (typeof document === 'undefined') return;
    var l = normLang(lang);
    document.documentElement.lang = l;
    document.documentElement.dir = l === 'fa' ? 'rtl' : 'ltr';
  }

  var api = {
    STRINGS: STRINGS,
    LANGS: LANGS,
    DEFAULT_LANG: DEFAULT_LANG,
    normLang: normLang,
    t: t,
    fmtNum: fmtNum,
    fmtTime: fmtTime,
    fmtDateTime: fmtDateTime,
    errText: errText,
    applyDocLang: applyDocLang
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.I18N = api;
})(typeof self !== 'undefined' ? self : this);
