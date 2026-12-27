import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import VocabList from './components/VocabList';
import Flashcard from './components/Flashcard';
import CustomVocabModal from './components/CustomVocabModal';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api') ? RAW_API_BASE : `${RAW_API_BASE}/api`;

export default function App() {
  const [vocab, setVocab] = useState([]);

  const [viewMode, setViewMode] = useState(() => {
    return localStorage.getItem('vocab_viewMode') || 'list';
  });
  const [currentIndex, setCurrentIndex] = useState(() => {
    const saved = localStorage.getItem('vocab_currentIndex');
    return saved ? parseInt(saved, 10) : 0;
  });
  const [bookFilter, setBookFilter] = useState(() => {
    return localStorage.getItem('vocab_bookFilter') || 'UNLEARNED';
  });
  const [searchQuery, setSearchQuery] = useState('');

  const [isFlipped, setIsFlipped] = useState(false);
  const [showExamples, setShowExamples] = useState(false);
  const [isShuffled, setIsShuffled] = useState(() => {
    return localStorage.getItem('vocab_isShuffled') === 'true';
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    localStorage.setItem('vocab_viewMode', viewMode);
  }, [viewMode]);

  useEffect(() => {
    localStorage.setItem('vocab_currentIndex', currentIndex);
  }, [currentIndex]);

  useEffect(() => {
    localStorage.setItem('vocab_bookFilter', bookFilter);
  }, [bookFilter]);

  useEffect(() => {
    localStorage.setItem('vocab_isShuffled', isShuffled);
  }, [isShuffled]);

  // 从后端获取数据，支持通过 ?shuffle=true/false 拿取打乱后的数据
  const fetchVocab = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`${API_BASE}/vocab?shuffle=${isShuffled}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const data = await res.json();
      setVocab(data);
    } catch (err) {
      console.error('加载词库失败:', err);
      setError(`无法连接后端服务 (${RAW_API_BASE})`);
    } finally {
      setLoading(false);
    }
  }, [isShuffled]);

  // 当 isShuffled 改变时，自动触发重新请求后端
  useEffect(() => {
    fetchVocab();
  }, [isShuffled, fetchVocab]);

  const filteredVocab = useMemo(() => {
    let list = [...vocab];

    if (bookFilter === 'CUSTOM') {
      list = list.filter((w) => w.source === 'custom');
    } else if (bookFilter === 'LEARNED') {
      list = list.filter((w) => w.is_learned === 1);
    } else if (bookFilter === 'UNLEARNED') {
      list = list.filter((w) => w.is_learned === 0 && w.is_favorite === 0);
    } else if (bookFilter === 'FAV') {
      list = list.filter((w) => w.is_favorite === 1);
    }

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      list = list.filter(
        (w) =>
          (w.word && w.word.toLowerCase().includes(query)) ||
          (w.full_word && w.full_word.toLowerCase().includes(query)) ||
          (w.pos_meaning && w.pos_meaning.toLowerCase().includes(query))
      );
    }

    return list;
  }, [vocab, bookFilter, searchQuery]);

  useEffect(() => {
    if (viewMode === 'card') {
      if (filteredVocab.length === 0) {
        setViewMode('list');
        setCurrentIndex(0);
      } else if (currentIndex >= filteredVocab.length) {
        setCurrentIndex(filteredVocab.length - 1);
      }
    }
  }, [filteredVocab, currentIndex, viewMode]);

  const handleFilterChange = (newFilter) => {
    setBookFilter(newFilter);
    setSearchQuery('');
    setViewMode('list');
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowExamples(false);
  };

  const currentWord = filteredVocab[currentIndex] || null;

  const customCount = useMemo(
    () => vocab.filter((w) => w.source === 'custom').length,
    [vocab]
  );

  const stats = useMemo(() => {
    const total = vocab.length;
    const learned = vocab.filter((w) => w.is_learned === 1).length;
    const favorite = vocab.filter((w) => w.is_favorite === 1).length;
    const unlearned = vocab.filter((w) => w.is_learned === 0 && w.is_favorite === 0).length;
    const percent = total > 0 ? ((learned / total) * 100).toFixed(0) : 0;
    return { total, learned, favorite, unlearned, percent };
  }, [vocab]);

  const handleNext = useCallback(() => {
    if (currentIndex < filteredVocab.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setIsFlipped(false);
      setShowExamples(false);
    }
  }, [currentIndex, filteredVocab.length]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setIsFlipped(false);
      setShowExamples(false);
    }
  }, [currentIndex]);

  const handleSpeakWord = async (wordText) => {
    if (!wordText) return;
    try {
      const res = await fetch(`${API_BASE}/vocab/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: wordText }),
      });
      if (!res.ok) throw new Error('语音生成失败');
      const blob = await res.blob();
      const audioUrl = URL.createObjectURL(blob);
      const audio = new Audio(audioUrl);
      audio.play();
    } catch (e) {
      console.error('播放音频出错:', e);
    }
  };

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setModalOpen(true);
  };

  const handleOpenEditModal = (item) => {
    setEditingItem(item);
    setModalOpen(true);
  };

  const handleSaveCustom = async (payload) => {
    const isEdit = Boolean(editingItem);
    const res = await fetch(`${API_BASE}/vocab/custom`, {
      method: isEdit ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.detail || '保存失败');
    }
    await fetchVocab();
    if (!isEdit) {
      setCurrentIndex(0);
    }
  };

  const handleDeleteCustom = async (item) => {
    const targetWord = item?.word;
    if (!targetWord) return;
    if (!window.confirm(`确定删除自定义单词 "${targetWord}" 吗？`)) return;

    try {
      const res = await fetch(`${API_BASE}/vocab/custom`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: targetWord }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || '删除失败');
      }
      await fetchVocab();
      setIsFlipped(false);
      setShowExamples(false);
    } catch (err) {
      console.error('删除自定义单词失败:', err);
      alert(err.message || '删除失败');
    }
  };

  const toggleFavorite = useCallback(
    async (wordKey) => {
      try {
        const res = await fetch(`${API_BASE}/vocab/favorite`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ word: wordKey }),
        });
        const updated = await res.json();

        setVocab((prev) =>
          prev.map((w) => {
            if (w.full_word === wordKey || w.word === wordKey) {
              return {
                ...w,
                is_favorite: updated.is_favorite,
                is_learned: updated.is_learned,
              };
            }
            return w;
          })
        );

        if (bookFilter !== 'CUSTOM') {
          if (bookFilter !== 'UNLEARNED' && updated.is_favorite === 0) {
            setCurrentIndex(0);
          } else if (currentIndex < filteredVocab.length - 1) {
            handleNext();
          }
        }
        setIsFlipped(false);
        setShowExamples(false);
      } catch (e) {
        console.error('更新收藏失败', e);
      }
    },
    [bookFilter, currentIndex, filteredVocab.length, handleNext]
  );

  const toggleLearned = useCallback(
    async (wordKey) => {
      try {
        const res = await fetch(`${API_BASE}/vocab/learned`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ word: wordKey }),
        });
        const updated = await res.json();

        setVocab((prev) =>
          prev.map((w) => {
            if (w.full_word === wordKey || w.word === wordKey) {
              return {
                ...w,
                is_learned: updated.is_learned,
                is_favorite: updated.is_favorite,
              };
            }
            return w;
          })
        );

        if (bookFilter !== 'CUSTOM') {
          if (bookFilter !== 'UNLEARNED' && updated.is_learned === 0) {
            setCurrentIndex(0);
          } else if (currentIndex < filteredVocab.length - 1) {
            handleNext();
          }
        }
        setIsFlipped(false);
        setShowExamples(false);
      } catch (e) {
        console.error('更新学习状态失败', e);
      }
    },
    [bookFilter, currentIndex, filteredVocab.length, handleNext]
  );

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
      if (viewMode !== 'card' || modalOpen) return;

      if (e.code === 'ArrowRight') handleNext();
      if (e.code === 'ArrowLeft') handlePrev();
      if (e.code === 'Space') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
      }
      if (e.key === 'e' || e.key === 'E') {
        setShowExamples((prev) => !prev);
      }
      if (e.key === 'l' || e.key === 'L') {
        if (currentWord) toggleLearned(currentWord.full_word || currentWord.word);
      }
      if (e.key === 's' || e.key === 'S') {
        if (currentWord) toggleFavorite(currentWord.full_word || currentWord.word);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewMode, modalOpen, handleNext, handlePrev, currentWord, toggleLearned, toggleFavorite]);

  const handleResetProgress = async () => {
    if (window.confirm('确定要重置所有学习进度吗？')) {
      try {
        await fetch(`${API_BASE}/vocab/reset`, { method: 'POST' });
        setVocab((prev) => prev.map((w) => ({ ...w, is_learned: 0, is_favorite: 0 })));
        setCurrentIndex(0);
      } catch (e) {
        console.error('重置失败', e);
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 md:pl-72 flex flex-col font-sans">
      <Sidebar
        bookFilter={bookFilter}
        setBookFilter={handleFilterChange}
        customCount={customCount}
        onOpenAddModal={handleOpenAddModal}
        stats={stats}
        onReset={handleResetProgress}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
      />

      <header className="p-4 bg-white border-b border-slate-200 flex justify-between items-center md:hidden">
        <button
          onClick={() => setIsSidebarOpen(true)}
          className="px-3 py-1.5 bg-slate-100 rounded-xl text-xs font-bold"
        >
          ☰ 菜单
        </button>
        <span className="font-extrabold text-slate-900 text-sm">🇩🇪 德语背单词</span>
        <button
          onClick={handleOpenAddModal}
          className="px-3 py-1.5 bg-indigo-600 text-white rounded-xl text-xs font-bold"
        >
          ＋ 添加
        </button>
      </header>

      <main className="flex-1 flex flex-col items-center p-6 md:p-10">
        {loading ? (
          <div className="my-auto text-center p-8 space-y-3">
            <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="font-bold text-slate-500 text-sm">载入中...</p>
          </div>
        ) : error ? (
          <div className="my-auto bg-white border border-rose-200 p-8 rounded-3xl max-w-md text-center shadow-xl space-y-4">
            <p className="font-bold text-slate-900">未连接后端</p>
            <p className="text-xs text-slate-500">{error}</p>
            <button
              onClick={fetchVocab}
              className="px-6 py-2 bg-slate-900 text-white text-xs font-bold rounded-2xl"
            >
              重试
            </button>
          </div>
        ) : filteredVocab.length === 0 && searchQuery === '' ? (
          <div className="my-auto text-center p-10 bg-white rounded-3xl border border-slate-200 shadow-sm">
            <h3 className="font-black text-slate-900 text-lg mb-2">当前分类列表已空</h3>
            <p className="text-slate-500 text-xs mb-6">
              {bookFilter === 'CUSTOM'
                ? '还没有自定义生词，点击下方按钮添加第一个单词吧。'
                : '太棒了！该分类下没有需要学习的单词了。'}
            </p>
            {bookFilter === 'CUSTOM' ? (
              <button
                onClick={handleOpenAddModal}
                className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100"
              >
                ＋ 添加自定义单词
              </button>
            ) : (
              <button
                onClick={() => handleFilterChange('UNLEARNED')}
                className="px-6 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100"
              >
                切换至待学习
              </button>
            )}
          </div>
        ) : viewMode === 'list' ? (
          <div className="w-full max-w-2xl flex flex-col gap-4">
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 搜索德语单词..."
                className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl text-xs font-medium shadow-sm focus:outline-none focus:border-indigo-600 transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 px-2 py-1"
                >
                  清除
                </button>
              )}
            </div>

            {filteredVocab.length === 0 ? (
              <div className="text-center p-10 bg-white rounded-3xl border border-slate-200 shadow-sm">
                <p className="text-slate-500 text-xs">没有找到与 "{searchQuery}" 相关的单词</p>
              </div>
            ) : (
              <VocabList
                vocab={filteredVocab}
                isShuffled={isShuffled}
                onToggleShuffle={() => setIsShuffled(!isShuffled)}
                onEditCustom={handleOpenEditModal}
                onDeleteCustom={handleDeleteCustom}
                onSelectWord={(selectedItem) => {
                  const index = filteredVocab.findIndex(
                    (w) => (w.full_word || w.word) === (selectedItem.full_word || selectedItem.word)
                  );
                  if (index !== -1) {
                    setCurrentIndex(index);
                    setViewMode('card');
                    setIsFlipped(false);
                    setShowExamples(false);
                  }
                }}
              />
            )}
          </div>
        ) : (
          <div className="w-full max-w-lg flex flex-col items-center gap-6 my-auto">
            <Flashcard
              wordData={currentWord}
              isFlipped={isFlipped}
              onFlip={() => setIsFlipped(!isFlipped)}
              onToggleFav={() => currentWord && toggleFavorite(currentWord.full_word || currentWord.word)}
              onToggleLearned={() => currentWord && toggleLearned(currentWord.full_word || currentWord.word)}
              showExamples={showExamples}
              onToggleExamples={() => setShowExamples(!showExamples)}
              onBackToList={() => setViewMode('list')}
              onSpeak={() => currentWord && handleSpeakWord(currentWord.full_word)}
              onEditCustom={handleOpenEditModal}
              onDeleteCustom={handleDeleteCustom}
            />

            {filteredVocab.length > 0 && (
              <div className="w-full flex flex-col items-center gap-4">
                <div className="flex items-center justify-between w-full px-2">
                  <button
                    onClick={handlePrev}
                    disabled={currentIndex === 0}
                    className="px-6 py-3 rounded-2xl bg-white border border-slate-200 text-slate-700 font-bold text-xs shadow-xs hover:bg-slate-100 active:scale-95 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    ← 上一个
                  </button>

                  <span className="text-xs font-black text-slate-400 font-mono tracking-wider">
                    {currentIndex + 1} / {filteredVocab.length}
                  </span>

                  <button
                    onClick={handleNext}
                    disabled={currentIndex >= filteredVocab.length - 1}
                    className="px-6 py-3 rounded-2xl bg-indigo-600 text-white font-bold text-xs shadow-md shadow-indigo-200 hover:bg-indigo-700 active:scale-95 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    下一个 →
                  </button>
                </div>

                <div className="hidden sm:flex items-center gap-3 text-[10px] font-medium text-slate-400 bg-white px-4 py-2 rounded-full border border-slate-200 shadow-2xs">
                  <span>快捷键:</span>
                  <span>
                    <kbd className="px-1 bg-slate-100 rounded text-slate-600">Space</kbd> 翻面
                  </span>
                  <span>
                    <kbd className="px-1 bg-slate-100 rounded text-slate-600">E</kbd> 例句与拓展
                  </span>
                  <span>
                    <kbd className="px-1 bg-slate-100 rounded text-slate-600">L</kbd> 标记已掌握
                  </span>
                  <span>
                    <kbd className="px-1 bg-slate-100 rounded text-slate-600">S</kbd> 加入生词本
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <CustomVocabModal
        open={modalOpen}
        initialData={editingItem}
        onClose={() => {
          setModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveCustom}
      />
    </div>
  );
}