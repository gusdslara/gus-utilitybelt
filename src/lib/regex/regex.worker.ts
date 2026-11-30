import { evaluateRegex, type Request } from './evaluate.ts';

self.onmessage = (event: MessageEvent<Request>) => {
	self.postMessage(evaluateRegex(event.data));
};
