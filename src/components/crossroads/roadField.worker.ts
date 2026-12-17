import { computeRoadFieldBuffers, type RoadFieldInput } from './roadFieldKernel';

interface WorkerScopeLike {
  onmessage: ((ev: MessageEvent<RoadFieldInput>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
}

const workerScope = globalThis as unknown as WorkerScopeLike;

workerScope.onmessage = (event: MessageEvent<RoadFieldInput>) => {
  const result = computeRoadFieldBuffers(event.data);
  workerScope.postMessage(
    {
      size: result.size,
      maskBuffer: result.maskData.buffer,
      weightBuffer: result.weightData.buffer,
    },
    [result.maskData.buffer, result.weightData.buffer]
  );
};
