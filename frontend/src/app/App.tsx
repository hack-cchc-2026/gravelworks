import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import type { ApiClient } from '../api';
import { ApiProvider } from '../api/ApiProvider';
import { createQueryClient } from './queryClient';
import { routes } from './routes';

export function App({ client }: { client: ApiClient }) {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(() => createBrowserRouter(routes));
  return (
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={client}>
        <RouterProvider router={router} />
      </ApiProvider>
    </QueryClientProvider>
  );
}
