import React, { useEffect, useState } from 'react';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api') ? RAW_API_BASE : `${RAW_API_BASE}/api`;

const EMPTY_FORM = {
  word: '',
  article: '',
  pos_meaning: '',
  example: '',
  collocation: '',
  conjugation: '',
  association: '',
};

export default function CustomVocabModal({
  open,
  initialData = null,
  onClose,
  onSave,
}) {
  const isEdit = Boolean(initialData);
  const [form, setForm] = useState(EMPTY_FORM);
  const [issues, setIssues] = useState([]);
  const [senses, setSenses] = useState([]);
  const [selectedSenseIdxs, setSelectedSenseIdxs] = useState([]);
  const [statusNote, setStatusNote] = useState('');
  const [error, setError] = useState('');
  const [autofilling, setAutofilling] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setIssues([]);
    setSenses([]);
    setSelectedSenseIdxs([]);
    setStatusNote('');
    if (initialData) {
      setForm({
        word: initialData.word || '',
        article: initialData.article || '',
        pos_meaning: initialData.pos_meaning || '',
        example: initialData.example || '',
        collocation: initialData.collocation || '',
        conjugation: initialData.conjugation || '',
        association: initialData.association || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
  }, [open, initialData]);

  if (!open) return null;

  const setField = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  function handleClear() {
    setForm(EMPTY_FORM);
    setIssues([]);
    setSenses([]);
    setSelectedSenseIdxs([]);
    setStatusNote(isEdit ? '已清空当前输入，如需保留原词条请点取消。' : '');
    setError('');
  }

  // 根据选中的义项下标，同步生成完全一一对应的 pos_meaning 和 example
  function buildFromSenses(allSenses, activeIdxs, articleFallback = '') {
    const picked = activeIdxs.map((i) => allSenses[i]).filter(Boolean);
    if (picked.length === 0) {
      return { pos_meaning: '', example: '' };
    }

    const meanings = picked
      .map((s) => [s.pos, s.meaning].filter(Boolean).join(' ').trim())
      .filter(Boolean);

    const examples = picked
      .map((s) => (s.example || '').trim())
      .filter(Boolean);

    let posMeaning = meanings.join('；');
    if (articleFallback && posMeaning && !posMeaning.startsWith(articleFallback)) {
      posMeaning = `${articleFallback} ${posMeaning}`;
    }

    return {
      pos_meaning: posMeaning,
      example: examples.join('\n'),
    };
  }

  function toggleSense(idx) {
    setSelectedSenseIdxs((prev) => {
      const exists = prev.includes(idx);
      const nextIdxs = exists
        ? prev.filter((i) => i !== idx)
        : [...prev, idx].sort((a, b) => a - b);

      // 只要用户操作 + / -，就统一按选中集合同步重建释义和例句，确保上下严格对应
      setForm((prevForm) => ({
        ...prevForm,
        ...buildFromSenses(senses, nextIdxs, prevForm.article),
      }));

      return nextIdxs;
    });
  }

  async function handleAutofill() {
    if (!form.word.trim()) {
      setError('先输入德语单词（如 Ablauf），再点 AI 补全');
      return;
    }
    setAutofilling(true);
    setError('');
    setStatusNote('');
    try {
      const res = await fetch(`${API_BASE}/vocab/custom/autofill`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word: form.word.trim(),
          article: form.article,
          pos_meaning: form.pos_meaning.trim(),
          example: form.example.trim(),
          collocation: form.collocation.trim(),
          conjugation: form.conjugation.trim(),
          association: form.association.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'AI 补全失败');
      }

      const returnedSenses = Array.isArray(data.senses) ? data.senses : [];
      setIssues(Array.isArray(data.issues) ? data.issues : []);
      setSenses(returnedSenses);

      if (data.status !== 'success') {
        setSelectedSenseIdxs([]);
        setStatusNote(
          data.status === 'ambiguous'
            ? '存在多个常见义项，请在下方用 + / - 自由增减。'
            : data.status === 'invalid'
              ? '未能识别该词条，请检查拼写后再试。'
              : '存在需要确认的细节，请查看下方提示并手动修改。'
        );
        return;
      }

      const v = data.vocabulary || {};
      const nextArticle = form.article || data.article || '';
      const hasUserMeaning = Boolean(form.pos_meaning.trim());
      const hasUserExample = Boolean(form.example.trim());

      // 有 senses 时，默认全选并同步生成释义和例句，避免只出现第一个例句
      if (returnedSenses.length > 0 && !hasUserMeaning) {
        const allIdxs = returnedSenses.map((_, i) => i);
        const built = buildFromSenses(returnedSenses, allIdxs, nextArticle);
        setSelectedSenseIdxs(allIdxs);
        setForm((prev) => ({
          word: prev.word.trim() ? prev.word : v.word || prev.word,
          article: nextArticle,
          pos_meaning: built.pos_meaning || v.pos_meaning || '',
          example: hasUserExample ? prev.example : built.example || v.example || '',
          collocation: prev.collocation.trim() ? prev.collocation : v.collocation || '',
          conjugation: prev.conjugation.trim() ? prev.conjugation : v.conjugation || '',
          association: prev.association.trim() ? prev.association : v.association || '',
        }));
      } else {
        const nextPosMeaning = hasUserMeaning ? form.pos_meaning : v.pos_meaning || '';
        const preSelected = [];
        returnedSenses.forEach((s, idx) => {
          const m = (s.meaning || '').trim();
          if (m && nextPosMeaning.includes(m)) {
            preSelected.push(idx);
          }
        });
        setSelectedSenseIdxs(preSelected);
        setForm((prev) => ({
          word: prev.word.trim() ? prev.word : v.word || prev.word,
          article: nextArticle,
          pos_meaning: nextPosMeaning,
          example: hasUserExample ? prev.example : v.example || '',
          collocation: prev.collocation.trim() ? prev.collocation : v.collocation || '',
          conjugation: prev.conjugation.trim() ? prev.conjugation : v.conjugation || '',
          association: prev.association.trim() ? prev.association : v.association || '',
        }));
      }

      setStatusNote('已补全空白字段（保留你手填内容），下方义项可用 + / - 自由增减。');
    } catch (err) {
      setError(err.message || 'AI 补全失败');
    } finally {
      setAutofilling(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.word.trim()) {
      setError('单词不能为空');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSave({
        ...(isEdit ? { old_word: initialData.word } : {}),
        word: form.word.trim(),
        article: form.article,
        pos_meaning: form.pos_meaning.trim(),
        example: form.example.trim(),
        collocation: form.collocation.trim(),
        conjugation: form.conjugation.trim(),
        association: form.association.trim(),
      });
      onClose();
    } catch (err) {
      setError(err.message || '保存失败');
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    'w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-500 transition-colors';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl border border-slate-200 shadow-2xl p-6 md:p-7 space-y-5"
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <h3 className="text-lg font-black text-slate-900">
            {isEdit ? '编辑自定义单词' : '添加自定义单词'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center text-sm font-bold transition-colors"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                单词 <span className="text-rose-500">*</span>
              </label>
              <input
                value={form.word}
                onChange={setField('word')}
                placeholder="Ablauf"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                冠词提示
              </label>
              <select
                value={form.article}
                onChange={setField('article')}
                className={inputClass}
              >
                <option value="">无</option>
                <option value="der">der</option>
                <option value="die">die</option>
                <option value="das">das</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              词性与释义
            </label>
            <input
              value={form.pos_meaning}
              onChange={setField('pos_meaning')}
              placeholder="der , ..e 流出；排水口，(时间的)经过"
              className={inputClass}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              例句
            </label>
            <textarea
              rows={3}
              value={form.example}
              onChange={setField('example')}
              placeholder="Der Ablauf des Projekts verlief reibungslos. 项目进展顺利。"
              className={`${inputClass} resize-y`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                固定搭配
              </label>
              <input
                value={form.collocation}
                onChange={setField('collocation')}
                placeholder="die geschichtlichen Abläufe"
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                词形变化
              </label>
              <input
                value={form.conjugation}
                onChange={setField('conjugation')}
                placeholder="Abläufe"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              联想 / 派生词
            </label>
            <input
              value={form.association}
              onChange={setField('association')}
              placeholder="ablaufen"
              className={inputClass}
            />
          </div>

          {statusNote && (
            <div className="px-4 py-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs font-medium text-indigo-700">
              {statusNote}
            </div>
          )}

          {issues.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <div className="font-bold">纠错 / 提示</div>
              {issues.map((issue, idx) => (
                <div key={idx} className="leading-relaxed">
                  [{issue.field || '通用'}] {issue.original} → {issue.suggestion || '—'}
                  {issue.reason ? `：${issue.reason}` : ''}
                </div>
              ))}
            </div>
          )}

          {senses.length > 0 && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-700">义项选择</span>
                <span className="text-[11px] text-slate-400">点击 ＋ 加入，点击 － 移除</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {senses.map((s, idx) => {
                  const isSelected = selectedSenseIdxs.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleSense(idx)}
                      className={`px-3 py-1.5 rounded-xl border font-medium transition-colors flex items-center gap-1.5 text-left ${
                        isSelected
                          ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'
                      }`}
                    >
                      <span className="font-black text-sm leading-none">
                        {isSelected ? '−' : '+'}
                      </span>
                      <span>
                        {s.pos ? `${s.pos} ` : ''}
                        {s.meaning}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-600">
              {error}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutofill}
                disabled={autofilling || submitting}
                className="px-4 py-2.5 rounded-2xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold border border-indigo-200 transition-colors disabled:opacity-50"
              >
                {autofilling ? '✨ AI 补全中...' : '✨ AI 补全空白'}
              </button>

              <button
                type="button"
                onClick={handleClear}
                disabled={autofilling || submitting}
                className="px-3.5 py-2.5 rounded-2xl bg-slate-50 hover:bg-rose-50 text-slate-500 hover:text-rose-600 text-xs font-bold border border-slate-200 hover:border-rose-200 transition-colors disabled:opacity-50"
              >
                清空
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || autofilling}
                className="px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-md shadow-indigo-200 transition-colors disabled:opacity-50"
              >
                {submitting ? '保存中...' : '保存单词'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}