import { EventEmitter } from 'events';

/**
 * Internal Publish-Subscribe EventBus for decoupled communication
 * between different socket handlers, modules and game engines.
 */
class EventBus extends EventEmitter {
  constructor() {
    super();
  }
}

export const eventBus = new EventBus();
