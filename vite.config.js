import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function getBasePath() {
  if (process.env.VITE_BASE_PATH) {
    return process.env.VITE_BASE_PATH;
  }

  if (process.env.GITHUB_REPOSITORY) {
    const repositoryName = process.env.GITHUB_REPOSITORY.split('/').at(-1);
    return `/${repositoryName}/`;
  }

  return '/';
}

export default defineConfig({
  base: getBasePath(),
  plugins: [react()],
});
