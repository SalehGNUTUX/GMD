#!/bin/sh
# Refresh desktop + icon caches after DEB removal.
#
# الأيقوناتُ نسخَها after-install.sh إلى مجلّداتِ النظامِ ولا تملكُها الحزمة، فلا
# يحذفُها dpkg بنفسِه. تُحذَفُ عندَ الإزالةِ وحدَها: هذا النصُّ يجري أيضاً عندَ
# الترقيةِ (`upgrade`)، والحذفُ حينَها يمحو ما ستعيدُ الحزمةُ الجديدةُ نسخَه.
case "$1" in
    remove|purge)
        # بلا أقواسٍ حولَ المتغيّر: electron-builder يقرأُ كلَّ متغيّرٍ بين قوسَين معقوفَين في هذا الملفِّ
        # متغيّراً من متغيّراتِه فيرفضُ البناء، كما في after-install.sh
        for SIZE in 16 32 48 64 128 256 512; do
            rm -f "/usr/share/icons/hicolor/$SIZE""x""$SIZE/apps/gmd.png"
        done
        rm -f /usr/share/pixmaps/gmd.png
        ;;
esac

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications 2>/dev/null || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -q /usr/share/icons/hicolor 2>/dev/null || true
fi
exit 0
