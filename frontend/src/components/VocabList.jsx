import React from 'react';

export default function VocabList({
  vocab,
  onSelectWord,
  isShuffled,
  onToggleShuffle,
  onEditCustom,
  onDeleteCustom,
}) {
  const getArticleBadge = (article) => {
    switch (article?.toLowerCase()) {
      case 'der':
        return 'bg-blue-50 text-blue-600 border-blue-200';
      case 'die':
        return 'bg-rose-50 text-rose-600 border-rose-200';
      case 'das':
        return 'bg-amber-50 text-amber-600 border-amber-200';
      default:
        return 'bg-slate-50 text-slate-400 border-slate-200';
    }
  };

  const handleCardClick = (item) => {
    if (!item || typeof onSelectWord !== 'function') return;
    onSelectWord(item);
  };

  return (
    <div className="w-full max-w-5xl space-y-6">
      {/* 顶栏与乱序按钮 */}
      <div className="flex justify-between items-center bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="text-xs font-bold text-slate-500">
          共 <span className="text-indigo-600 font-mono text-sm">{vocab.length}</span> 个词汇
        </div>

        <button
          type="button"
          onClick={onToggleShuffle}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 active:scale-95 ${
            isShuffled
              ? 'bg-purple-600 text-white shadow-md shadow-purple-100'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <span>🎲</span>
          <span>{isShuffled ? '已打乱顺序 (点击恢复)' : '打乱顺序'}</span>
        </button>
      </div>

      {/* 列表网格 */}
      {vocab.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 text-slate-400">
          <p className="text-base font-bold text-slate-600">该分类下暂无单词</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {vocab.map((item, idx) => {
            const isCustom = item.source === 'custom';
            const stableKey = `${item.source || 'csv'}_${item.full_word || item.word}_${item.id ?? idx}`;

            return (
              <div
                key={stableKey}
                role="button"
                tabIndex={0}
                onClick={() => handleCardClick(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCardClick(item);
                  }
                }}
                className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer group flex flex-col justify-between relative overflow-hidden"
              >
                <div className="space-y-2">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {item.article && (
                        <span
                          className={`text-[10px] font-black px-2 py-0.5 rounded-md border uppercase ${getArticleBadge(
                            item.article
                          )}`}
                        >
                          {item.article}
                        </span>
                      )}
                      <h3 className="text-xl font-black text-slate-900 group-hover:text-indigo-600 transition-colors">
                        {item.word}
                      </h3>
                      {isCustom && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 border border-indigo-100">
                          自定义
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.is_favorite === 1 && (
                        <span className="text-amber-400 text-sm">★ 生词</span>
                      )}
                      {item.is_learned === 1 && (
                        <span className="text-emerald-500 font-bold text-xs">✓ 已学</span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 font-bold">{item.pos_meaning}</p>

                  {(item.example || item.collocation) && (
                    <p className="text-[11px] text-slate-400 font-medium line-clamp-1 italic pt-1">
                      {item.example || item.collocation}
                    </p>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center text-[10px] text-slate-400 font-medium">
                  <span>点击进入卡片学习</span>

                  {isCustom && (onEditCustom || onDeleteCustom) ? (
                    <div className="flex items-center gap-2">
                      {onEditCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditCustom(item);
                          }}
                          className="text-indigo-600 hover:underline font-bold"
                        >
                          编辑
                        </button>
                      )}
                      {onDeleteCustom && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustom(item);
                          }}
                          className="text-rose-500 hover:underline font-bold"
                        >
                          删除
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="group-hover:translate-x-1 transition-transform text-indigo-500 font-bold">
                      →
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}