import { buildParts } from './buildParts';
import { npcTransferables, type NpcReply, type NpcRequest } from './npcMessages';

interface WorkerScope {
  onmessage: ((event: MessageEvent<NpcRequest>) => void) | null;
  postMessage(message: NpcReply, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = ({ data }) => {
  try {
    const parts = buildParts(data);
    scope.postMessage({ id: data.id, ...parts }, npcTransferables(parts));
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
