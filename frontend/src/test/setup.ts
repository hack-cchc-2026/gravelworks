import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// findBy* and waitFor wait 5 s: with several suites at once the first render can pass the default 1 s.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => cleanup());
