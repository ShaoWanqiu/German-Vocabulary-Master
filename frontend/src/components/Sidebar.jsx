import React from 'react';

export default function Sidebar({
  bookFilter,
  setBookFilter,
  customCount = 0,
  onOpenAddModal,
  stats,
  onReset,
  isOpen,
  onClose,
}) {
  const safeStats = {
    total: stats?.total ?? 0,
    learned: stats?.learned ?? 0,
    favorite: stats?.favorite ?? 0,
    unlearned: stats?.unlearned ?? 0,
    percent: stats?.percent ?? 0,
  };

  const menuItems = [
    { key: 'UNLEARNED', label: '待学习', count: safeStats.unlearned, icon: '⏳' },
    { key: 'LEARNED', label: '已掌握', count: safeStats.learned, icon: '✅' },
    { key: 'FAV', label: '我的生词本', count: safeStats.favorite, icon: '⭐' },
    { key: 'CUSTOM', label: '自定义生词', count: customCount, icon: '✍️' },
  ];

  return (
    <>
      {/* 移动端遮罩 */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-slate-900/40 z-40 md:hidden backdrop-blur-xs"
        />
      )}

      <aside
        className={`fixed top-0 left-0 bottom-0 w-72 bg-white border-r border-slate-200/80 z-50 flex flex-col justify-between transition-transform duration-300 pb-[env(safe-area-inset-bottom)] ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* 顶部 Logo 与 标题 */}
        <div className="p-6 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center text-white font-black text-lg shadow-md shadow-indigo-200">
              🇩🇪
            </div>
            <div>
              <h1 className="font-black text-slate-900 text-base tracking-tight">德语背单词</h1>
              <p className="text-[11px] font-bold text-slate-400">German Vocabulary Master</p>
            </div>
          </div>

          {/* 进度环/进度条面板 */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-bold text-slate-600">总体学习进度</span>
              <span className="font-black text-indigo-600 font-mono">{safeStats.percent}%</span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
              <div
                className="bg-indigo-600 h-full rounded-full transition-all duration-500"
                style={{ width: `${safeStats.percent}%` }}
              />
            </div>
            <div className="flex justify-between text-[10px] text-slate-400 font-medium pt-1">
              <span>已掌握: {safeStats.learned}</span>
              <span>总词数: {safeStats.total}</span>
            </div>
          </div>

          {/* 导航菜单列表 */}
          <nav className="space-y-1.5">
            {menuItems.map((item) => {
              const active = bookFilter === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setBookFilter(item.key);
                    if (onClose) onClose();
                  }}
                  className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl font-bold text-xs transition-all ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-sm">{item.icon}</span>
                    <span>{item.label}</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-mono ${
                      active ? 'bg-indigo-200/60 text-indigo-800' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* 添加自定义单词按钮 */}
          {onOpenAddModal && (
            <button
              type="button"
              onClick={() => {
                onOpenAddModal();
                if (onClose) onClose();
              }}
              className="w-full py-2.5 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm shadow-indigo-200 transition-all flex items-center justify-center gap-1.5"
            >
              <span>＋</span> 添加单词
            </button>
          )}
        </div>

        {/* 底部重置按钮 */}
        <div className="p-6 border-t border-slate-100">
          <button
            onClick={onReset}
            className="w-full py-2.5 text-xs font-bold text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all flex items-center justify-center gap-1.5"
          >
            <span>🔄</span> 重置所有学习进度
          </button>
        </div>
      </aside>
    </>
  );
}