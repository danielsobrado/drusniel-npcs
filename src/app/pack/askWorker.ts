/** One question to a worker that is there only as long as the answer takes, and not even that when it is taken back. */
export function askWorker<Question, Answer, Result>(worker: Worker, question: Question, transfer: Transferable[], hear: (answer: Answer, done: (result: Result) => void, fail: (error: Error) => void) => void, signal?: AbortSignal): Promise<Result> {
  let stop = (): void => undefined;
  return new Promise<Result>((resolve, reject) => {
    signal?.throwIfAborted();
    stop = () => reject(signal?.reason);
    signal?.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => hear(data, resolve, reject);
    worker.onerror = ({ message }) => reject(new Error(message || 'A worker failed.'));
    worker.postMessage(question, transfer);
  }).finally(() => {
    signal?.removeEventListener('abort', stop);
    worker.terminate();
  });
}
