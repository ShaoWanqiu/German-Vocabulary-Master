import React, { useState, useEffect } from 'react';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api') ? RAW_API_BASE : `${RAW_API_BASE}/api`;

export default function Flashcard({
  wordData,
  isFlipped,
  onFlip,
  onToggleFav,
  onToggleLearned,
  showExamples,
  onToggleExamples,
  onBackToList,
  onEditCustom,
  onDeleteCustom,
}) {
  const [aiText, setAiText] = useState('');
  const [loadingAi, setLoadingAi] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  // 当单词变化时，重置 AI 状态
  useEffect(() => {
    setAiText('');
    setShowAiModal(false);
  }, [wordData?.full_word, wordData?.word]);

  const handleSpeak = (e) => {
    e.stopPropagation();
    const speakText = wordData?.full_word || wordData?.word;
    if (!speakText) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speakText);
    utterance.lang = 'de-DE';
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  };

  const fetchAiFromService = async (e) => {
    e.stopPropagation();
    if (loadingAi) return;
    setShowAiModal(true);
    setLoadingAi(true);
    try {
      const res = await fetch(`${API_BASE}/ai/explain`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: wordData.full_word || wordData.word,
          meaning: wordData.pos_meaning || '',
        }),
      });
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const data = await res.json();
      setAiText(data.explanation);
    } catch (err) {
      setAiText('⚠️ 无法连接到 AI 服务');
    } finally {
      setLoadingAi(false);
    }
  };

  if (!wordData) return null;

  const isCustom = wordData.source === 'custom';

  return (
    <div className="w-full max-w-lg perspective-1000 relative">
      <button
        onClick={onBackToList}
        className="mb-4 text-xs font-bold text-slate-500 hover:text-indigo-600 transition-colors"
      >
        ← 返回列表
      </button>

      {/* 卡片主体 */}
      <div
        onClick={onFlip}
        className={`w-full min-h-[400px] rounded-3xl p-8 cursor-pointer shadow-xl border flex flex-col justify-between transition-all duration-300 ${
          isFlipped ? 'bg-slate-900 text-white border-slate-800' : 'bg-white text-slate-800 border-slate-200'
        }`}
      >
        {/* 顶部标签栏 */}
        <div className="flex justify-between items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest opacity-50">
              {isFlipped ? 'DEFINITION' : 'WORD'}
            </span>
            {isCustom && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isFlipped
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-400/30'
                    : 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                }`}
              >
                自定义
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {isCustom && onEditCustom && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditCustom(wordData);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  isFlipped
                    ? 'text-slate-300 hover:bg-white/10'
                    : 'text-slate-500 hover:bg-slate-100 hover:text-indigo-600'
                }`}
              >
                编辑
              </button>
            )}
            {isCustom && onDeleteCustom && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteCustom(wordData);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  isFlipped
                    ? 'text-rose-300 hover:bg-rose-500/20'
                    : 'text-rose-500 hover:bg-rose-50'
                }`}
              >
                删除
              </button>
            )}
            <button onClick={handleSpeak} className="p-2 hover:bg-white/10 rounded-full transition-all">
              🔊
            </button>
          </div>
        </div>

        {/* 中间内容 */}
        <div className="my-auto text-center py-6">
          <h2 className="text-4xl font-black">
            {isFlipped ? wordData.pos_meaning : wordData.word}
          </h2>

          {/* 动词变位/词形变化：不翻转也能直接看到 */}
          {wordData.conjugation && (
            <div className="mt-3 text-xs font-medium text-indigo-500 opacity-90 tracking-wide">
              {wordData.conjugation}
            </div>
          )}

          {isFlipped && (
            <div className="mt-6 flex flex-col gap-3 items-center" onClick={(e) => e.stopPropagation()}>
              {/* 例句与拓展按钮 (包含例句、搭配、联想) */}
              <button
                onClick={onToggleExamples}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all border border-slate-700"
              >
                📖 例句与拓展 {showExamples ? '▲' : '▼'}
              </button>

              {showExamples && (
                <div className="w-full bg-slate-800/80 p-4 rounded-2xl text-xs text-slate-200 text-left border border-slate-700 space-y-3">
                  {/* 例句 */}
                  {wordData.example && (
                    <div>
                      <p className="font-semibold text-indigo-300 mb-0.5">例句：</p>
                      <p className="leading-relaxed">{wordData.example}</p>
                    </div>
                  )}

                  {/* 固定搭配 */}
                  {wordData.collocation && (
                    <div>
                      <p className="font-semibold text-indigo-300 mb-0.5">固定搭配：</p>
                      <p className="leading-relaxed">{wordData.collocation}</p>
                    </div>
                  )}

                  {/* 联想记忆 */}
                  {wordData.association && (
                    <div>
                      <p className="font-semibold text-indigo-300 mb-0.5">联想记忆：</p>
                      <p className="leading-relaxed">{wordData.association}</p>
                    </div>
                  )}

                  {!wordData.example && !wordData.collocation && !wordData.association && (
                    <p className="text-slate-400">暂无拓展数据</p>
                  )}
                </div>
              )}

              {/* AI 助记按钮 */}
              <button
                onClick={fetchAiFromService}
                className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-900/50"
              >
                ✨ AI 助记
              </button>
            </div>
          )}
        </div>

        {/* 底部功能栏：收藏与掌握 */}
        <div className="flex gap-3 pt-6 border-t border-slate-700/20">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleFav();
            }}
            className={`flex-1 py-3 rounded-2xl text-xs font-bold transition-all ${
              wordData.is_favorite
                ? 'bg-slate-200 text-slate-800 border border-slate-300'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {wordData.is_favorite ? '🔄 重置为待学习' : '⭐ 加入生词本'}
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleLearned();
            }}
            className={`flex-1 py-3 rounded-2xl text-xs font-bold transition-all ${
              wordData.is_learned
                ? 'bg-slate-200 text-slate-800 border border-slate-300'
                : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
            }`}
          >
            {wordData.is_learned ? '🔄 重置为待学习' : '✅ 标记已掌握'}
          </button>
        </div>
      </div>

      {/* AI 弹窗 */}
      {showAiModal && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-50 bg-slate-900 rounded-3xl p-6 border border-indigo-500 text-white flex flex-col"
        >
          <div className="flex justify-between mb-4">
            <h3 className="font-bold text-sm">AI 解释</h3>
            <button onClick={() => setShowAiModal(false)} className="text-slate-400 hover:text-white">
              ✕
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
              {loadingAi ? '分析中...' : aiText}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}