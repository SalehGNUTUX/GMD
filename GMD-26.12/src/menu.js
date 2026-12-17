import {
  Film, Music, Brain, RefreshCw, Zap, Scissors,
  Info, Settings, History, Library, AudioLines, FolderDown, Link2, Minimize2,
} from 'lucide-react'

/**
 * الأقسامُ مجموعاتٌ بما يريدُه المستخدمُ لا بما تستعملُه الشيفرة: ينزّلُ، أو يعملُ
 * بما عندَه من ملفّات، أو يرجعُ إلى ما نزّلَه. وكانت اثنتا عشرةَ بلاطةً في شبكةٍ
 * واحدة، يجاورُ فيها «المشغّلُ» «تحويلَ ملفٍّ موجود» ويضيعُ «السجلُّ» بينهما.
 *
 * و«رابطٌ مباشر» و«الملفّات» بابانِ لشاشةٍ واحدة: من يريدُ أن ينزّلَ ملفّاً يبحثُ
 * عنه في التنزيل، ومن يبحثُ عمّا نزّلَه يجدُه في مكتبتِه.
 *
 * ومنها البطاقاتُ والقائمةُ الجانبيّةُ معاً، فلا يظهرُ قسمٌ في إحداهما دونَ الأخرى.
 */
export const menuGroups = [
  { title: 'menuGroups.download', items: [
    { id: 'files',    icon: Link2,      color: 'from-lime-600 to-green-500',     label: 'menu.direct',          desc: 'descriptions.direct', key: 'direct' },
    { id: 'video',    icon: Film,       color: 'from-red-600 to-red-500',        label: 'menu.downloadVideo',   desc: 'descriptions.downloadVideo' },
    { id: 'audio',    icon: Music,      color: 'from-orange-600 to-amber-500',   label: 'menu.downloadAudio',   desc: 'descriptions.downloadAudio' },
    { id: 'smart',    icon: Brain,      color: 'from-purple-600 to-pink-500',    label: 'menu.downloadConvert', desc: 'descriptions.downloadConvert' },
    { id: 'extra',    icon: Zap,        color: 'from-yellow-600 to-orange-500',  label: 'menu.extraOptions',    desc: 'descriptions.extraOptions' },
  ] },
  { title: 'menuGroups.library', items: [
    { id: 'gallery',  icon: Library,    color: 'from-emerald-600 to-teal-500',   label: 'menu.gallery',         desc: 'descriptions.gallery' },
    { id: 'files',    icon: FolderDown, color: 'from-lime-600 to-green-500',     label: 'menu.files',           desc: 'descriptions.files' },
    { id: 'player',   icon: AudioLines, color: 'from-fuchsia-600 to-purple-500', label: 'menu.player',          desc: 'descriptions.player' },
    { id: 'history',  icon: History,    color: 'from-violet-600 to-indigo-500',  label: 'menu.history',         desc: 'descriptions.history' },
  ] },
  { title: 'menuGroups.tools', items: [
    { id: 'convert',  icon: RefreshCw,  color: 'from-blue-600 to-cyan-500',      label: 'menu.convertLocal',    desc: 'descriptions.convertLocal' },
    { id: 'shrink',   icon: Minimize2,  color: 'from-amber-600 to-yellow-500',   label: 'menu.shrink',          desc: 'descriptions.shrink' },
    { id: 'clip',     icon: Scissors,   color: 'from-teal-600 to-emerald-500',   label: 'menu.clipMedia',       desc: 'descriptions.clipMedia' },
    { id: 'info',     icon: Info,       color: 'from-sky-600 to-blue-500',       label: 'menu.mediaInfo',       desc: 'descriptions.mediaInfo' },
    { id: 'settings', icon: Settings,   color: 'from-gray-600 to-gray-500',      label: 'menu.settings',        desc: 'descriptions.settings' },
  ] },
]
