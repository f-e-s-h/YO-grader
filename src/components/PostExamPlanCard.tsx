import { useState } from 'react';
import { PostExamActionPlan } from '../types';
import { LatexText } from './LatexText';
import { Clock, Check, Copy, AlertCircle, Compass } from 'lucide-react';

interface PostExamPlanCardProps {
  plan: PostExamActionPlan;
  subject?: string;
}

export function PostExamPlanCard({ plan }: PostExamPlanCardProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = [
      `=== 24-HOUR POST-EXAM REMEDIATION PROTOCOL ===`,
      `Primary Deficit: Task ${plan.primaryLeak.taskId} (-${plan.primaryLeak.pointsLost}p) - ${plan.primaryLeak.skill}`,
      `Diagnosis: ${plan.primaryLeak.briefDiagnosis}`,
      ``,
      `[PHASE 1: TONIGHT - Max ${plan.tonightPhase.timeLimitMinutes} min (Zero Heavy Calculation)]`,
      ...plan.tonightPhase.directives.map((d, i) => `${i + 1}. ${d}`),
      ``,
      `[PHASE 2: TOMORROW - Max ${plan.tomorrowPhase.timeLimitMinutes} min (Targeted Active Recall)]`,
      ...plan.tomorrowPhase.directives.map((d, i) => `${i + 1}. ${d}`),
      ``,
      `[EXAMINATION RULE]`,
      plan.examinationRule,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Clipboard write failed:', err);
    }
  };

  return (
    <div
      id="post-exam-protocol-card"
      className="bg-white border border-zinc-300 rounded-xl p-5 sm:p-6 shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-zinc-700" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-900">
              24-Hour Remediation Protocol
            </h3>
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            Single-exam recovery roadmap tailored to today's primary point deduction.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-emerald-700">Protocol Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-zinc-500" />
              <span>Copy Protocol</span>
            </>
          )}
        </button>
      </div>

      {/* Primary Leak Diagnostic Bar */}
      <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3.5 space-y-1 text-xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="font-bold text-zinc-900">
            Primary Target: Task {plan.primaryLeak.taskId}
          </span>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-mono font-semibold">
              -{plan.primaryLeak.pointsLost}p
            </span>
            <span className="px-2 py-0.5 rounded bg-zinc-200 text-zinc-800 font-medium">
              {plan.primaryLeak.skill}
            </span>
          </div>
        </div>
        <div className="text-zinc-600 pt-1">
          <span className="font-semibold text-zinc-800">Diagnosis: </span>
          <LatexText content={plan.primaryLeak.briefDiagnosis} as="span" />
        </div>
      </div>

      {/* Two-Phase Execution Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* Phase 1: Tonight */}
        <div className="border border-zinc-200 rounded-lg p-4 bg-zinc-50/60 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
              <span className="font-bold uppercase tracking-wider text-zinc-800">
                Phase 1: Immediate Evening
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 bg-white px-2 py-0.5 rounded border border-zinc-200">
                <Clock className="w-3 h-3 text-zinc-400" />
                Max {plan.tonightPhase.timeLimitMinutes} min
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Cognitive rest phase. Zero scratchpad calculation. Verify formulas and close mental loops.
            </p>

            <ul className="space-y-2 pt-1">
              {plan.tonightPhase.directives.map((dir, idx) => (
                <li key={idx} className="flex items-start gap-2 text-zinc-700">
                  <span className="font-mono text-zinc-400 text-[11px] mt-0.5 shrink-0">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <LatexText content={dir} as="span" />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Phase 2: Tomorrow */}
        <div className="border border-zinc-200 rounded-lg p-4 bg-zinc-50/60 flex flex-col justify-between space-y-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
              <span className="font-bold uppercase tracking-wider text-zinc-800">
                Phase 2: Next Day
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-500 bg-white px-2 py-0.5 rounded border border-zinc-200">
                <Clock className="w-3 h-3 text-zinc-400" />
                Max {plan.tomorrowPhase.timeLimitMinutes} min
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">
              Targeted active recall. Re-solve exclusively the primary deficit with solution concealed.
            </p>

            <ul className="space-y-2 pt-1">
              {plan.tomorrowPhase.directives.map((dir, idx) => (
                <li key={idx} className="flex items-start gap-2 text-zinc-700">
                  <span className="font-mono text-zinc-400 text-[11px] mt-0.5 shrink-0">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <LatexText content={dir} as="span" />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Examination Rule Banner */}
      <div className="p-3.5 bg-zinc-900 text-zinc-100 rounded-lg text-xs space-y-1">
        <div className="flex items-center gap-1.5 text-zinc-400 uppercase text-[10px] font-bold tracking-wider">
          <AlertCircle className="w-3.5 h-3.5 text-zinc-300" />
          <span>Operational Examination Constraint</span>
        </div>
        <div className="text-zinc-200 font-medium leading-relaxed pl-5">
          <LatexText content={plan.examinationRule} as="span" />
        </div>
      </div>
    </div>
  );
}
