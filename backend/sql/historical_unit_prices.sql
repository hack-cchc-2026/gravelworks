CREATE TABLE IF NOT EXISTS historical_unit_prices (
    price_id text PRIMARY KEY,
    description text NOT NULL CHECK (length(trim(description)) > 0),
    original_code text NOT NULL,
    unit text NOT NULL,
    currency text NOT NULL CHECK (currency IN ('CLP', 'UF')),
    unit_price numeric NOT NULL CHECK (unit_price > 0 AND unit_price <> 'NaN'::numeric),
    tender text NOT NULL,
    offer text NOT NULL,
    source_row integer NOT NULL CHECK (source_row >= 2),
    source_path text NOT NULL,
    date date,
    status text NOT NULL DEFAULT 'candidate' CHECK (status = 'candidate'),
    UNIQUE (tender, offer, original_code)
);
CREATE INDEX IF NOT EXISTS historical_unit_prices_tender_unit_currency_idx
    ON historical_unit_prices(tender, unit, currency);
