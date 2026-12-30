// 오래 걸릴 수 있는 계산. 되도록 따로 도는 작업자(worker)에 맡기고, 안 되면 그 자리에서 한다.
import { advise } from './solver.js';
import { generate, dailyLevel } from './generator.js';

export const JOBS = {
  advise: ({ level, history }) => advise(level, history),
  endless: ({ seed, number }) => generate(seed, number),
  daily: ({ year, month, day }) => dailyLevel(new Date(year, month, day)),
};

let worker = null;
let broken = false;
let nextId = 0;
const waiting = new Map();

function open() {
  if (worker || broken) return;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  } catch {
    broken = true;
    return;
  }
  worker.onmessage = ({ data }) => {
    const job = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) job?.reject(new Error(data.error));
    else job?.resolve(data.value);
  };
  worker.onerror = () => {
    // 모듈 작업자를 모르는 브라우저. 기다리던 일을 여기서 마저 한다.
    broken = true;
    worker = null;
    for (const { name, input, resolve, reject } of waiting.values()) here(name, input).then(resolve, reject);
    waiting.clear();
  };
}

const here = async (name, input) => JOBS[name](input);

export function ask(name, input) {
  open();
  if (broken) return here(name, input);
  return new Promise((resolve, reject) => {
    nextId += 1;
    waiting.set(nextId, { name, input, resolve, reject });
    worker.postMessage({ id: nextId, name, input });
  });
}
