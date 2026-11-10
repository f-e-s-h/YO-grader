import { useState, useMemo, type FormEvent } from 'react';
import {
  ParsedExamMetadata,
  ParsedExamTask,
  SkillStat,
  Subject,
  RecommendationTier,
} from '../types';
import { computeTaskRecommendations } from '../utils/taskRecommender';
import { SAMPLE_EXAMS } from '../data/sampleExams';
import { SKILL_LABELS } from '../constants/skills';
import {
  Sparkles,
  UploadCloud,
  FileText,
  Target,
  Lightbulb,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  RefreshCw,
  HelpCircle,
  Zap,
} from 'lucide-react';

interface ExamRecommenderViewProps {
  skillStats: SkillStat[];
  onOpenInHints?: (taskHint: string, subject: Subject) => void;
  onOpenInRevision?: (taskHint: string, subject: Subject) => void;
}

export function ExamRecommenderView({
  skillStats,
  onOpenInHints,
  onOpenInRevision,
}: ExamRecommenderViewProps) {
  // State
  const [currentExam, setCurrentExam] = useState<ParsedExamMetadata | null>(SAMPLE_EXAMS[0]);
  const [selectedSubject, setSelectedSubject] = useState<Subject>('math');
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [sectionFilter, setSectionFilter] = useState<'all' | 'A' | 'B1' | 'B2'>('all');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  // Compute recommendations dynamically against current student skill statistics
  const recommendations = useMemo(() => {
    if (!currentExam) return [];
    return computeTaskRecommendations(currentExam.tasks, skillStats);
  }, [currentExam, skillStats]);

  // Top 3 priority picks
  const topRecommendations = useMemo(() => {
    return recommendations.slice(0, 3);
  }, [recommendations]);

  // Filtered task list
  const filteredRecommendations = useMemo(() => {
    if (sectionFilter === 'all') return recommendations;
    return recommendations.filter((r) => r.task.section === sectionFilter);
  }, [recommendations, sectionFilter]);

  const handleFileUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!uploadedFile) {
      setErrorMessage('Valitse ensin YO-kokeen PDF-tiedosto.');
      return;
    }

    setErrorMessage(null);
    setIsParsing(true);

    try {
      const formData = new FormData();
      formData.append('examPdf', uploadedFile);
      formData.append('subject', selectedSubject);

      const res = await fetch('/api/exam-recommender/parse', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Kokeen jäsennys epäonnistui.');
      }

      setCurrentExam(data.exam);
      setUploadedFile(null);
    } catch (err: any) {
      console.error('Failed to parse exam PDF:', err);
      setErrorMessage(err.message || 'Kokeen jäsennys epäonnistui.');
    } finally {
      setIsParsing(false);
    }
  };

  const loadSampleExam = (sample: ParsedExamMetadata) => {
    setCurrentExam(sample);
    setSelectedSubject(sample.examSubject);
    setErrorMessage(null);
  };

  const getTierBadge = (tier: RecommendationTier) => {
    switch (tier) {
      case 'critical_weakness':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200">
            <AlertTriangle className="w-3 h-3 text-rose-600" />
            Korkein suositus (Heikkous)
          </span>
        );
      case 'blind_spot':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
            <Sparkles className="w-3 h-3 text-amber-600" />
            Suositus (Diagnostinen katvealue)
          </span>
        );
      case 'refinement':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            <Zap className="w-3 h-3 text-blue-600" />
            Vahvistettava taito
          </span>
        );
      case 'mastered':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            Hallittu taito
          </span>
        );
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-8 px-4 sm:px-6 space-y-8">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-zinc-900 tracking-tight">
              YO-Tehtäväsuosittelija
            </h2>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Sparkles className="w-3 h-3 text-indigo-500" />
              Taitoprofiilipohjainen
            </span>
          </div>
          <p className="text-sm text-zinc-600 mt-1">
            Lataa kokonainen YO-koepaperi. Tekoäly poimii kaikki tehtävät ja suosittelee juuri sinun
            taitojesi kehittymiselle optimaalisimmat ongelmat ilman turhaa manuaalista selailua.
          </p>
        </div>

        {/* Preset quick buttons */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-medium text-zinc-500">Valmiit kokeet:</span>
          {SAMPLE_EXAMS.map((s) => (
            <button
              key={s.examTitle}
              type="button"
              onClick={() => loadSampleExam(s)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                currentExam?.examTitle === s.examTitle
                  ? 'bg-zinc-800 text-white border-zinc-800 shadow-xs'
                  : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              {s.examSubject === 'math' ? 'Kevät 2024 Pitkä matikka' : 'Syksy 2023 Fysiikka'}
            </button>
          ))}
        </div>
      </div>

      {/* PDF Upload Card */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
          <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
            <UploadCloud className="w-4 h-4 text-indigo-600" />
            Lataa oma YO-koepaperi (PDF)
          </h3>
          <span className="text-xs text-zinc-500">Gemini 2.5 Flash · Tehtävien automaattinen poiminta</span>
        </div>

        <form onSubmit={handleFileUpload} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Valitse koepaperin PDF (esim. Abitti / YTL -tiedosto)
              </label>
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setUploadedFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-zinc-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-zinc-100 file:text-zinc-700 hover:file:bg-zinc-200 cursor-pointer border border-zinc-200 rounded-lg p-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Aine
              </label>
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value as Subject)}
                className="w-full text-xs border border-zinc-200 rounded-lg px-3 py-2 bg-white text-zinc-800 font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="math">Pitkä matematiikka (MAA)</option>
                <option value="physics">Fysiikka (FY)</option>
              </select>
            </div>
          </div>

          {errorMessage && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="text-xs text-zinc-500 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              <span>Tekoäly lukee kaavat, rakenneosiot (A/B) ja luokittelee taitoluokat automaattisesti.</span>
            </div>

            <button
              type="submit"
              disabled={!uploadedFile || isParsing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white transition-colors shadow-xs"
            >
              {isParsing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Jäsennetään tehtäviä...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Poimi tehtävät tekoälyllä
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Loaded Exam Banner */}
      {currentExam && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50 border border-zinc-200 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 font-bold shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  {currentExam.examTitle || `${currentExam.examSubject === 'math' ? 'Pitkä matematiikka' : 'Fysiikka'} -koe`}
                </h3>
                <p className="text-xs text-zinc-500">
                  {currentExam.tasks.length} tehtävää tunnistettu ·{' '}
                  {currentExam.examSubject === 'math' ? 'Pitkä matematiikka' : 'Fysiikka'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs px-2.5 py-1 rounded-md font-semibold bg-white border border-zinc-200 text-zinc-700">
                {currentExam.tasks.reduce((sum, t) => sum + t.maxPoints, 0)} p kokonaisuus
              </span>
            </div>
          </div>

          {/* Top 3 Personalized Recommendations */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                  <Target className="w-5 h-5 text-indigo-600" />
                  Kärkisuositukset sinulle (Top 3)
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Valittu taitotilastojesi perusteella paikkaamaan heikkouksia ja poistamaan osaamisen katvealueita.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topRecommendations.map((rec, idx) => {
                const { task } = rec;
                return (
                  <div
                    key={task.taskId}
                    className="bg-white border-2 border-indigo-100 hover:border-indigo-300 rounded-xl p-4 shadow-xs flex flex-col justify-between space-y-3 transition-colors relative"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-600 text-white font-bold text-xs">
                          #{idx + 1}
                        </span>
                        {getTierBadge(rec.tier)}
                      </div>

                      <div>
                        <h4 className="font-bold text-sm text-zinc-900 leading-snug">
                          {task.taskTitle}
                        </h4>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-1">
                          <span className="font-semibold text-zinc-700">
                            {task.section ? `Osa ${task.section}` : 'Perustehtävä'}
                          </span>
                          <span>·</span>
                          <span className="font-mono">{task.maxPoints} pistettä</span>
                          <span>·</span>
                          <span className="capitalize">{task.estimatedDifficulty || 'standard'}</span>
                        </div>
                      </div>

                      {/* Reason Box */}
                      <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 leading-relaxed">
                        <strong className="text-zinc-900 block font-semibold mb-0.5">
                          Miksi suositeltu:
                        </strong>
                        {rec.reason}
                      </div>

                      {/* Summary */}
                      <p className="text-xs text-zinc-600 line-clamp-2">
                        {task.summary}
                      </p>
                    </div>

                    {/* Action buttons */}
                    <div className="pt-2 border-t border-zinc-100 flex items-center gap-2">
                      {onOpenInHints && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenInHints(
                              `Tehtävä ${task.taskId}: ${task.taskTitle}`,
                              currentExam.examSubject
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors"
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                          Vinkkiportaat
                        </button>
                      )}

                      {onOpenInRevision && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenInRevision(
                              `Tehtävä ${task.taskId}`,
                              currentExam.examSubject
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-2xs"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Tee & Pisteytä
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Full Exam Task Browser */}
          <div className="space-y-3 pt-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Kaikki kokeen tehtävät ({filteredRecommendations.length})
                </h3>
                <p className="text-xs text-zinc-500">
                  Järjestetty suositusindeksin mukaan (korkein tarve ensin).
                </p>
              </div>

              {/* Section Filter */}
              <div className="flex items-center bg-zinc-100 p-1 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setSectionFilter('all')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    sectionFilter === 'all'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Kaikki
                </button>
                <button
                  type="button"
                  onClick={() => setSectionFilter('A')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    sectionFilter === 'A'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Osa A
                </button>
                <button
                  type="button"
                  onClick={() => setSectionFilter('B1')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    sectionFilter === 'B1'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Osa B1
                </button>
                <button
                  type="button"
                  onClick={() => setSectionFilter('B2')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    sectionFilter === 'B2'
                      ? 'bg-white text-zinc-900 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  Osa B2
                </button>
              </div>
            </div>

            {/* Task rows */}
            <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs divide-y divide-zinc-200">
              {filteredRecommendations.map((rec) => {
                const { task } = rec;
                const isExpanded = expandedTaskId === task.taskId;

                return (
                  <div
                    key={task.taskId}
                    className="p-4 hover:bg-zinc-50/70 transition-colors space-y-2 cursor-pointer"
                    onClick={() => setExpandedTaskId(isExpanded ? null : task.taskId)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-700 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                          {task.taskId}
                        </span>
                        <div>
                          <div className="font-bold text-sm text-zinc-900">
                            {task.taskTitle}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-zinc-500 mt-0.5 flex-wrap">
                            <span className="font-semibold text-zinc-700">
                              Osa {task.section || 'Yleinen'}
                            </span>
                            <span>·</span>
                            <span className="font-mono">{task.maxPoints} p</span>
                            <span>·</span>
                            {getTierBadge(rec.tier)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-center">
                        <div className="flex items-center gap-1 flex-wrap">
                          {task.skills.map((s) => (
                            <span
                              key={s}
                              className="text-[10px] px-2 py-0.5 rounded font-medium bg-zinc-100 text-zinc-700"
                            >
                              {SKILL_LABELS[s] ? SKILL_LABELS[s].split('(')[0].trim() : s}
                            </span>
                          ))}
                        </div>

                        <button
                          type="button"
                          className="text-zinc-400 hover:text-zinc-700 p-1"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Accordion content */}
                    {isExpanded && (
                      <div className="pt-3 border-t border-zinc-100 text-xs space-y-3">
                        <div className="p-3 bg-zinc-50 rounded-lg border border-zinc-200">
                          <span className="font-semibold text-zinc-900 block mb-1">
                            Suosittelijan perustelu:
                          </span>
                          <p className="text-zinc-700 leading-relaxed">{rec.reason}</p>
                        </div>

                        <div>
                          <span className="font-semibold text-zinc-900 block mb-1">
                            Tehtävän kuvaus / ydinidea:
                          </span>
                          <p className="text-zinc-600 leading-relaxed">{task.summary}</p>
                        </div>

                        {task.taskStatementSnippet && (
                          <div className="p-2.5 bg-indigo-50/50 rounded-lg border border-indigo-100 font-mono text-[11px] text-indigo-950">
                            <strong>Tehtävänanto:</strong> {task.taskStatementSnippet}
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-2">
                          {onOpenInHints && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenInHints(
                                  `Tehtävä ${task.taskId}: ${task.taskTitle}`,
                                  currentExam.examSubject
                                );
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 transition-colors"
                            >
                              <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                              Avaa vinkkiportaissa
                            </button>
                          )}

                          {onOpenInRevision && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenInRevision(
                                  `Tehtävä ${task.taskId}`,
                                  currentExam.examSubject
                                );
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Harjoittele & Pisteytä
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Info Footer */}
      <div className="text-xs text-zinc-500 flex items-center justify-between border-t border-zinc-200 pt-4 flex-wrap gap-2">
        <span className="flex items-center gap-1">
          <HelpCircle className="w-3.5 h-3.5" />
          Suositukset huomioivat koehistorian, uusintatehtävät ja luottamusvälit
        </span>
        <span>
          YTL-yhteensopiva (Pitkä matematiikka 120p / Fysiikka 120p)
        </span>
      </div>
    </div>
  );
}

function Info(props: any) {
  return <HelpCircle {...props} />;
}
