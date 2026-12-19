import './itemizado.css';
import { CURRENCIES, CURRENCY_LABEL, type Currency } from './money';

/**
 * $ or UF, for the prices of the screen. On a wide screen it sits with the actions of the project head; on a phone
 * (`inBody`) it stays in sight at the top of the screen, not in the ⋮ of the head, so the unit of every price shows.
 */
export function CurrencyToggle({ currency, onChange, inBody = false }: { currency: Currency; onChange: (next: Currency) => void; inBody?: boolean }) {
  return (
    <div className={inBody ? 'gw-segmented gw-currency-toggle' : 'gw-segmented'} role="group" aria-label="Moneda">
      {CURRENCIES.map((option) => (
        <button key={option} type="button" aria-pressed={option === currency} onClick={() => onChange(option)}>
          {CURRENCY_LABEL[option]}
        </button>
      ))}
    </div>
  );
}
