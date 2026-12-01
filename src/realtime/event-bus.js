import { EventEmitter } from 'events';

/**
 * Internal Publish-Subscribe EventBus for decoupled communication
 * between different socket handlers, modules and game engines.
 */
class EventBus extends EventEmitter {
  constructor() {
    super();
    // Several Socket.IO servers (one per test, one in prod) may subscribe to the
    // internal events; raise the limit to avoid spurious MaxListeners warnings.
    this.setMaxListeners(50);
  }
}

export const eventBus = new EventBus();
