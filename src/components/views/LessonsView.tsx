import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, ChevronRight, Circle, RotateCcw } from 'lucide-react';
import { useNotifications } from '../../context/NotificationContext.tsx';
import {
  CURRICULUM_LESSONS,
  LESSON_CATEGORIES,
  loadCompletedLessonIds,
  markLessonCompleted,
  type Lesson,
  type LessonCategory,
} from '../../data/lessons.ts';

export function LessonsView() {
  const { notify } = useNotifications();
  const [selectedCategory, setSelectedCategory] = useState<LessonCategory>('all');
  const [completedIds, setCompletedIds] = useState<string[]>(loadCompletedLessonIds);
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [finished, setFinished] = useState(false);

  const visibleLessons =
    selectedCategory === 'all'
      ? CURRICULUM_LESSONS
      : CURRICULUM_LESSONS.filter((l) => l.category === selectedCategory);

  const completionPct = Math.round((completedIds.length / CURRICULUM_LESSONS.length) * 100);

  const startLesson = (lesson: Lesson) => {
    setActiveLesson(lesson);
    setStepIndex(0);
    setSelectedOption(null);
    setSubmitted(false);
    setFinished(false);
  };

  const handleNext = () => {
    if (!activeLesson) return;
    if (stepIndex < activeLesson.steps.length - 1) {
      setStepIndex((i) => i + 1);
      setSelectedOption(null);
      setSubmitted(false);
    } else {
      const updated = markLessonCompleted(activeLesson.id);
      setCompletedIds(updated);
      setFinished(true);
      notify('Lesson completed', `You finished "${activeLesson.title}".`, 'success');
    }
  };

  if (activeLesson) {
    const step = activeLesson.steps[stepIndex];
    const progressPct = Math.round(((stepIndex + (finished ? 1 : 0)) / activeLesson.steps.length) * 100);

    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-12">
        <button
          type="button"
          onClick={() => setActiveLesson(null)}
          className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium transition-opacity hover:opacity-75"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Curriculum</span>
        </button>

        <div
          className="mt-6 rounded-xl border p-6 sm:p-8"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-4">
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              <span>{activeLesson.title}</span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Step {Math.min(stepIndex + 1, activeLesson.steps.length)} of {activeLesson.steps.length}
              </span>
            </div>
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--accent-brand)' }}>
              {progressPct}%
            </span>
          </div>

          <div
            className="mt-3 h-1.5 w-full overflow-hidden rounded-full"
            style={{ backgroundColor: 'var(--bg-muted)' }}
          >
            <div
              className="h-full transition-all duration-300"
              style={{ width: `${progressPct}%`, backgroundColor: 'var(--accent-brand)' }}
            />
          </div>

          {finished ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12" style={{ color: 'var(--status-success)' }} />
              <h2
                className="mt-4 font-serif text-3xl font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                Lesson Complete
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm" style={{ color: 'var(--text-secondary)' }}>
                You completed all steps of “{activeLesson.title}”. Your progress has been saved to your study record.
              </p>
              <div className="mt-8 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => startLesson(activeLesson)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-4 py-2.5 text-xs font-semibold"
                  style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-primary)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Review Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveLesson(null)}
                  className="cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                >
                  Return to Lessons
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-8">
              <h2
                className="font-serif text-2xl font-semibold text-balance"
                style={{ color: 'var(--text-primary)' }}
              >
                {step.title}
              </h2>

              <div
                className="mt-4 whitespace-pre-line text-[15px] leading-relaxed"
                style={{ color: 'var(--text-primary)' }}
              >
                {step.content}
              </div>

              {step.type === 'quiz' && step.question && step.options && (
                <div className="mt-6 space-y-3">
                  <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {step.question}
                  </p>

                  <div className="space-y-2.5">
                    {step.options.map((option, idx) => {
                      const isSelected = selectedOption === idx;
                      const isCorrect = step.correctOptionIndex === idx;
                      let borderColor = 'var(--border-hairline)';
                      let bgColor = 'var(--bg-canvas)';

                      if (submitted) {
                        if (isCorrect) {
                          borderColor = 'var(--status-success)';
                          bgColor = 'color-mix(in srgb, var(--status-success) 10%, var(--bg-surface))';
                        } else if (isSelected) {
                          borderColor = 'var(--status-error)';
                          bgColor = 'color-mix(in srgb, var(--status-error) 10%, var(--bg-surface))';
                        }
                      } else if (isSelected) {
                        borderColor = 'var(--accent-ink)';
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={submitted}
                          onClick={() => setSelectedOption(idx)}
                          className="flex w-full cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-colors disabled:cursor-default"
                          style={{
                            borderColor,
                            backgroundColor: bgColor,
                            color: 'var(--text-primary)',
                          }}
                        >
                          {submitted && isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--status-success)' }} />
                          ) : (
                            <Circle
                              className="h-4 w-4 shrink-0"
                              style={{
                                color: isSelected ? 'var(--accent-brand)' : 'var(--text-secondary)',
                              }}
                            />
                          )}
                          <span>{option}</span>
                        </button>
                      );
                    })}
                  </div>

                  {submitted && step.explanation && (
                    <div
                      className="mt-4 rounded-lg border p-4 text-sm leading-relaxed"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-hairline)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <strong className="font-semibold">Explanation: </strong>
                      {step.explanation}
                    </div>
                  )}
                </div>
              )}

              <div
                className="mt-8 flex items-center justify-end gap-3 border-t pt-5"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                {step.type === 'quiz' && !submitted ? (
                  <button
                    type="button"
                    disabled={selectedOption === null}
                    onClick={() => setSubmitted(true)}
                    className="cursor-pointer rounded-md px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 disabled:opacity-45"
                    style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                  >
                    Check Answer
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{ backgroundColor: 'var(--accent-ink)', color: 'var(--text-inverse)' }}
                  >
                    <span>
                      {stepIndex < activeLesson.steps.length - 1 ? 'Next Step' : 'Finish Lesson'}
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      <section className="border-b pb-6" style={{ borderColor: 'var(--border-hairline)' }}>
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <h1
              className="font-serif text-3xl font-semibold tracking-tight text-balance sm:text-4xl"
              style={{ color: 'var(--text-primary)' }}
            >
              Structured Lessons &amp; Active Recall
            </h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Bite-sized interactive modules across language, technology, science, and deliberate study habits.
            </p>
          </div>

          <div className="min-w-[220px]">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: 'var(--text-secondary)' }}>Curriculum progress</span>
              <span className="font-mono font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {completedIds.length} / {CURRICULUM_LESSONS.length} ({completionPct}%)
              </span>
            </div>
            <div
              className="mt-2 h-2 w-full overflow-hidden rounded-full"
              style={{ backgroundColor: 'var(--bg-muted)' }}
            >
              <div
                className="h-full transition-all duration-300"
                style={{ width: `${completionPct}%`, backgroundColor: 'var(--accent-brand)' }}
              />
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1">
          {LESSON_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className="cursor-pointer rounded-md px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-ink)' : 'transparent',
                  color: active ? 'var(--text-inverse)' : 'var(--text-secondary)',
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </section>

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {visibleLessons.map((lesson, idx) => {
          const isCompleted = completedIds.includes(lesson.id);
          return (
            <article
              key={lesson.id}
              onClick={() => startLesson(lesson)}
              className="group flex cursor-pointer flex-col justify-between rounded-xl border p-6 transition-colors"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div>
                <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-secondary)' }}>
                  <span className="font-mono tabular-nums">
                    0{idx + 1}. {lesson.duration}
                  </span>
                  {isCompleted ? (
                    <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--status-success)' }}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Completed
                    </span>
                  ) : (
                    <span>{lesson.steps.length} steps</span>
                  )}
                </div>

                <h2
                  className="mt-3 font-serif text-xl font-semibold leading-snug text-balance transition-opacity group-hover:opacity-80"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {lesson.title}
                </h2>

                <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {lesson.description}
                </p>
              </div>

              <div
                className="mt-6 flex items-center justify-between border-t pt-4 text-xs"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <span style={{ color: 'var(--text-secondary)' }}>{lesson.level}</span>
                <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--accent-brand)' }}>
                  <span>{isCompleted ? 'Review' : 'Start Lesson'}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
