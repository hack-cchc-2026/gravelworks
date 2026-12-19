import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import type { ApiClient } from '../api/client';
import { ApiProvider } from '../api/ApiProvider';
import { createMockClient, type MockOptions } from '../api/mock';
import { routes } from '../app/routes';

/** Renders the whole app at `path` against an in-memory API. */
export function renderApp(path = '/projects', options: { client?: ApiClient; mock?: MockOptions } = {}) {
  const client = options.client ?? createMockClient({ seed: true, ...options.mock });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <RouterProvider router={router} />
      </ApiProvider>
    </QueryClientProvider>,
  );
  return { ...view, client, router, queryClient };
}
