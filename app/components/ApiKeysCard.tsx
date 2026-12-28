import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ApiKeyCheck } from '@contract/types';
import { useI18n } from '../i18n/I18nProvider';
import { ApiKeysResult, formatBalance, isLowBalance, saveApiKey, testApiKey } from '../lib/apiKeys';
import { InlineText } from './InlineText';
import { Notice } from './Notice';
import { BUTTON_DARK, BUTTON_SM, HELP, INPUT, LINK_PLAIN } from './ui';

type Busy = null | 'saving' | 'testing' | 'removing';

/**
 * T12: the DeepSeek key on the Setup page: add or replace it (saved and tested in one step), test the saved one, or
 * remove it. The page never gets the key back from the server, only whether one is set.
 */
export function ApiKeysCard({ initiallySet }: { initiallySet: boolean }) {
  const { t } = useI18n();
  const p = t.setup.providers;
  const [key, setKey] = useState<ApiKeyCheck>({ provider: 'DeepSeek', set: initiallySet });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (step: Exclude<Busy, null>, call: () => Promise<ApiKeysResult>): Promise<boolean> => {
    setBusy(step);
    setError(null);
    const result = await call();
    if (result.ok === true) setKey(result.key);
    else setError(result.rejected ? p.rejected : p.failed(result.error));
    setBusy(null);
    return result.ok;
  };

  const save = async () => {
    if (!(await run('saving', () => saveApiKey(text)))) return;
    setText('');
    await run('testing', testApiKey);
  };

  const { result, balance } = key;
  const amount = balance && formatBalance(balance, t.locale);
  const StateIcon = key.set ? CheckCircle2 : XCircle;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-y border-line py-2.5">
        <span className="font-semibold text-ink">DeepSeek</span>
        <span className={`inline-flex items-center gap-1.5 ${key.set ? 'font-semibold text-ink' : 'text-muted'}`}>
          <StateIcon className="h-4 w-4" aria-hidden="true" />
          {key.set ? p.yes : p.no}
        </span>
        {key.set && (
          <span className="ml-auto flex gap-2">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => run('testing', testApiKey)}
              className={BUTTON_SM}
            >
              {busy === 'testing' ? p.testing : p.test}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => window.confirm(p.confirmRemove) && run('removing', () => saveApiKey(''))}
              className={BUTTON_SM}
            >
              {p.remove}
            </button>
          </span>
        )}
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {!key.set && !error && <Notice kind="info">{p.none}</Notice>}
      {result === 'ok' && !isLowBalance(balance) && <Notice kind="ok">{p.works(amount)}</Notice>}
      {result === 'ok' && isLowBalance(balance) && (
        <Notice kind="info">
          <InlineText text={p.low(amount!)} />
        </Notice>
      )}
      {result === 'invalid' && <Notice kind="error">{p.invalid}</Notice>}
      {result === 'no_balance' && (
        <Notice kind="error">
          <InlineText text={p.noBalance} />
        </Notice>
      )}
      {result === 'unreachable' && <Notice kind="info">{p.unreachable}</Notice>}
      {key.fromEnvironment && (
        <Notice kind="info">
          <InlineText text={p.fromEnvironment} />
        </Notice>
      )}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && busy === null) save();
        }}
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1.5 text-[15px] font-semibold text-ink-2">
          {key.set ? p.replaceLabel : p.addLabel}
          <input
            type="password"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="sk-…"
            autoComplete="off"
            spellCheck={false}
            className={`${INPUT} w-full font-mono text-[15px] font-normal`}
          />
        </label>
        <button type="submit" disabled={!text.trim() || busy !== null} className={BUTTON_DARK}>
          {busy === 'saving' ? p.saving : p.save}
        </button>
      </form>
      <p className={HELP}>
        {p.where}{' '}
        <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer" className={LINK_PLAIN}>
          platform.deepseek.com
        </a>
        . <InlineText text={p.intro} />
      </p>
    </div>
  );
}
