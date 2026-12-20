import { useId, useState } from 'react';
import './itemizado.css';
import { Modal } from '../gestion/Modal';
import { useApus } from '../presupuesto/stores';
import { convertApus, convertPrices, pricedCount } from './convert';
import { CURRENCIES, CURRENCY_LABEL, formatMoney, parsePrice, priceToText, type Currency } from './money';
import { getPriceStore, usePrices } from './prices';

type Props = { currency: Currency; onChange: (next: Currency) => void; inBody?: boolean; projectId?: string };

/**
 * $ or UF, for the prices of the screen. On a wide screen it sits with the actions of the project head; on a phone
 * (`inBody`) it stays in sight at the top of the screen, not in the ⋮ of the head, so the unit of every price shows.
 *
 * With `projectId`, a project that already has prices does not just relabel them: it asks for the value of the UF and
 * converts the unit prices and the APUs, so $129.360 never shows as UF 129.360.
 */
export function CurrencyToggle({ projectId, ...props }: Props) {
  return projectId ? <ConvertingToggle projectId={projectId} {...props} /> : <Segmented {...props} />;
}

function Segmented({ currency, onChange, inBody = false }: Omit<Props, 'projectId'>) {
  return (
    <div className={inBody ? 'gw-segmented gw-currency-toggle' : 'gw-segmented'} role="group" aria-label="Moneda">
      {CURRENCIES.map((option) => (
        <button key={option} type="button" aria-pressed={option === currency} onClick={() => option !== currency && onChange(option)}>
          {CURRENCY_LABEL[option]}
        </button>
      ))}
    </div>
  );
}

const UF_KEY = 'gw:uf-value';

function lastUfValue(): string {
  try {
    const kept = Number(localStorage.getItem(UF_KEY));
    return Number.isFinite(kept) && kept > 0 ? priceToText(kept) : '';
  } catch {
    return '';
  }
}

function rememberUfValue(value: number) {
  try {
    localStorage.setItem(UF_KEY, String(value));
  } catch {
    // Not kept: it is asked again next time.
  }
}

function ConvertingToggle({ projectId, currency, onChange, inBody }: Omit<Props, 'projectId'> & { projectId: string }) {
  const { prices } = usePrices(projectId);
  const { apus, setMany } = useApus(projectId);
  const [target, setTarget] = useState<Currency | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const fieldId = useId();
  const hintId = useId();
  const count = pricedCount(prices, apus);

  function request(next: Currency) {
    if (count === 0) {
      onChange(next);
      return;
    }
    setText(lastUfValue());
    setError(null);
    setTarget(next);
  }

  function convert() {
    if (!target) return;
    const parsed = parsePrice(text);
    if (!parsed.ok || parsed.value === null || parsed.value <= 0) {
      setError('Escribe el valor de la UF en pesos, por ejemplo 39.500.');
      return;
    }
    const ufValue = parsed.value;
    const store = getPriceStore();
    const from = currency;
    for (const [key, value] of Object.entries(convertPrices(prices, from, target, ufValue))) {
      const [conditionId, ...rest] = key.split('|');
      store.set(projectId, conditionId, rest.join('|'), value);
    }
    if (Object.keys(apus).length > 0) setMany(convertApus(apus, from, target, ufValue));
    rememberUfValue(ufValue);
    onChange(target);
    setTarget(null);
  }

  const parsed = parsePrice(text);
  const example = parsed.ok && parsed.value ? parsed.value : null;

  return (
    <>
      <Segmented currency={currency} onChange={request} inBody={inBody} />
      {target && (
        <Modal
          title={`Pasar los precios a ${target === 'UF' ? 'UF' : 'pesos'}`}
          onClose={() => setTarget(null)}
          foot={
            <>
              <button type="button" className="gw-btn gw-btn--text" onClick={() => setTarget(null)}>
                Cancelar
              </button>
              <button type="button" className="gw-btn gw-btn--primary" onClick={convert}>
                Convertir precios
              </button>
            </>
          }
        >
          <p>
            Este proyecto tiene {count === 1 ? '1 precio' : `${count} precios`} escritos en {currency === 'CLP' ? 'pesos' : 'UF'}. Para que el
            total no cambie, se convierten con el valor de la UF.
          </p>
          <label className="gw-label" htmlFor={fieldId}>
            Valor de la UF en pesos
          </label>
          <input
            id={fieldId}
            className="gw-input"
            inputMode="decimal"
            value={text}
            aria-describedby={hintId}
            aria-invalid={error !== null}
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') convert();
            }}
          />
          <p id={hintId} className={error ? 'gw-field-error' : 'gw-hint'} role={error ? 'alert' : undefined}>
            {error ??
              (example
                ? target === 'UF'
                  ? `Ejemplo: $100.000 quedan en ${formatMoney(100_000 / example, 'UF')}.`
                  : `Ejemplo: UF 1 queda en ${formatMoney(example, 'CLP')}.`
                : 'Usa el valor de la UF del día de la oferta.')}
          </p>
        </Modal>
      )}
    </>
  );
}
