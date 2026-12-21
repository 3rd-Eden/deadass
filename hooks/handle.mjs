import { handleHook } from '../src/plugin/host.mjs';
import { invoked } from '../src/plugin/invocation.mjs';

let payload;
try {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  payload = JSON.parse(input);
  const response = await handleHook(payload, process.env.PLUGIN_DATA);
  console.log(JSON.stringify(response));
} catch (error) {
  console.error('deadass hook: ' + error.message);
  const startup = payload?.hook_event_name === 'UserPromptSubmit' && invoked(payload.prompt);
  console.log(JSON.stringify(startup ? { decision: 'block', reason: 'Deadass startup failed. ' + error.message } : {}));
}
