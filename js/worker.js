import { JOBS } from './jobs.js';

self.onmessage = ({ data: { id, name, input } }) => {
  try {
    self.postMessage({ id, value: JOBS[name](input) });
  } catch (error) {
    self.postMessage({ id, error: String(error.message ?? error) });
  }
};
