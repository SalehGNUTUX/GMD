#!/usr/bin/env python3
"""يُحوِّلُ نصوصَ التصويرِ إلى الإنجليزيّةِ في مكانِها — على الخادمِ وحدَه:  python3 en.py ملفّ…
   أسماءُ المادّةِ تُبدَّلُ أينما وردت، وأسماءُ الأزرارِ بينَ علامتَيها كما في ملفّاتِ الترجمة."""
import re, sys
NAMES = {
 'غروب على جبال الأطلس': 'Sunset over the Atlas', 'غروب على': 'Sunset over', 'ليل الصحراء': 'Desert Night', 'صباح على المحيط': 'Morning by the Ocean', 'ضباب الغابة': 'Forest Mist',
 'قمم الثلج': 'Snowy Peaks', 'بحيرة الفجر': 'Dawn Lake', 'شفق بنفسجي': 'Violet Dusk', 'رحلة في الطبيعة': 'A Trip in Nature', 'نسيم المساء': 'Evening Breeze', 'ضوء على النحاس': 'Light on Copper',
 'كتاب صوتي - حكايات الطريق': 'Audiobook - Tales of the Road', 'الفصل الأول': 'Chapter One', 'الفصل الثاني': 'Chapter Two', 'الفصل الثالث': 'Chapter Three', 'قناة الطبيعة': 'Nature Channel', 'أنغام حرّة': 'Free Melodies',
 'مشهد هادئ للشمس وهي تغيب خلف قمم الأطلس.': 'A calm view of the sun setting behind the Atlas peaks.', 'مشهد هادئ للشمس وهي تغيب خلف القمم': 'A calm view of the sun setting behind the peaks',
 'صُوِّر في آخر النهار من الجهة الجنوبيّة.': 'Filmed late in the day from the southern side.', '00:00 البداية': '00:00 Start', '01:10 الشمس عند الأفق': '01:10 Sun on the horizon', '02:05 أوّل الليل': '02:05 Nightfall',
 '<span>الرئيسة</span><span>المقاطع</span><span>التنزيلات</span>': '<span>Home</span><span>Videos</span><span>Downloads</span>', 'ملفّات للتنزيل': 'Files to download', 'نظام دبيان 13': 'Debian 13 system',
 'أصوات الطبيعة': 'Nature sounds', 'خلفيّات الشاشة': 'Wallpapers', 'دليل الرحلة': 'Travel guide', 'خريطة المسار': 'Route map', 'lang="ar" dir="rtl"': 'lang="en" dir="ltr"' }
LABELS = {'الصوتيّات': 'Audio', 'المرئيّات': 'Video', 'اقتصاص': 'Trim', 'لاحقاً': 'Later', 'متابعة المهامّ': 'Task monitor', 'حذف': 'Delete', 'تراجع': 'Undo', 'تنزيل فيديو': 'Download Video', 'تنزيل صوت': 'Download Audio',
 'جلب': 'Fetch', 'خيارات إضافية': 'Extra options', 'رابط مباشر': 'Direct link', 'تنزيل': 'Download', 'المعرض': 'Gallery', 'تشغيل': 'Play', 'مستوى الصوت': 'Volume', 'المشغّل': 'Player', 'إغلاق المشغّل': 'Close the player',
 'السجلّ': 'History', 'تقليص الحجم': 'Reduce size', 'معلومات الوسائط': 'Media Info', 'الإعدادات': 'Settings'}
# لغةُ الواجهة، والمشهدُ الأخيرُ باللغةِ الأخرى
LANG = [("reload('en', 'dark')", "reload('@', 'dark')"), ("reload('ar', ", "reload('en', "), ("reload('@'", "reload('ar'"), ("prefs('en', 'DARK')", "prefs('@', 'DARK')"), ("prefs('ar', ", "prefs('en', "), ("prefs('@'", "prefs('ar'"),
 ("'i18nextLng', 'ar'", "'i18nextLng', 'en'"), ('--lang=ar', '--lang=en'), ("LANGUAGE: 'ar', LANG: 'ar_MA.UTF-8'", "LANGUAGE: 'en', LANG: 'en_US.UTF-8'")]
for f in sys.argv[1:]:
    s = open(f, encoding='utf-8').read()
    for a in sorted(NAMES, key=len, reverse=True): s = s.replace(a, NAMES[a])
    for a, b in LABELS.items(): s = s.replace(f"'{a}'", f"'{b}'")
    for a, b in LANG: s = s.replace(a, b)
    open(f, 'w', encoding='utf-8').write(s)
    for n, l in enumerate(s.split('\n'), 1):
        l = re.sub(r'(^\s*|\s{2,}|\s)(#|//) .*|/\*.*?\*/|^\s*"""[\s\S]*|^\s+python3 .*', '', l)
        if re.search('[ء-ي]', l): print('بقيَ بالعربيّة', f, n, l.strip()[:110])
