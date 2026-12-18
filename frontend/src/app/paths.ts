/** Paths in one place, so links never spell a route by hand. */
export const paths = {
  projects: () => '/projects',
  project: (projectId: string) => `/projects/${projectId}`,
  page: (projectId: string, pageId: string) => `/projects/${projectId}/pages/${pageId}`,
};
