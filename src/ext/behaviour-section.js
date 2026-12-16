/**
 * Interaction and data-volume settings.
 */
import { DEFAULT_ORDER, ORDERS } from '../chat/order';
import { ON_OFF, switchItem } from './items';

/**
 * Build the Behaviour accordion section.
 *
 * @returns {object} The section definition.
 */
export function behaviourSection() {
    return {
        type: 'items',
        label: 'Behaviour',
        items: {
            order: {
                ref: 'chatbox.order',
                type: 'string',
                component: 'dropdown',
                label: 'Message order',
                description:
                    'Messages are in time order when Timestamp (numeric) is set under Message metadata, ' +
                    'and in Message ID order when it is not. Oldest first puts the newest message at ' +
                    'the bottom, as a chat reads. Newest first starts at the other end, and keeps the ' +
                    'newest rows when Maximum messages cuts them short. A reader can flip it from the ' +
                    'bar above the conversation.',
                defaultValue: DEFAULT_ORDER,
                options: [
                    { value: ORDERS.OLDEST, label: 'Oldest first' },
                    { value: ORDERS.NEWEST, label: 'Newest first' },
                ],
            },
            // The reader's own order, in the bar. Off makes Message order above the only one.
            showOrderToggle: switchItem({
                ref: 'chatbox.showOrderToggle',
                label: 'Show message order button',
                description:
                    'A button in the bar above the conversation that shows the newest message first, ' +
                    'for as long as the object is open. It gives way when Message order changes.',
                defaultValue: true,
            }),
            onBubbleClick: {
                ref: 'chatbox.onBubbleClick',
                type: 'string',
                component: 'dropdown',
                label: 'Clicking a message',
                description:
                    'Selects the conversation narrows to the clicked message’s thread, or — with ' +
                    'no thread — to both people of a From → To exchange.',
                defaultValue: 'selectAuthor',
                options: [
                    { value: 'selectAuthor', label: 'Selects the participant (sender)' },
                    { value: 'selectRecipient', label: 'Selects the recipient (From → To)' },
                    { value: 'selectConversation', label: 'Selects the conversation' },
                    { value: 'selectMessage', label: 'Selects the message' },
                    { value: 'showDetails', label: 'Opens the details' },
                    { value: 'none', label: 'Does nothing' },
                ],
            },
            bodyFormat: {
                ref: 'chatbox.bodyFormat',
                type: 'string',
                component: 'dropdown',
                label: 'Message body',
                description:
                    'Plain text is the safe default. Markdown renders without raw HTML, but ' +
                    'field values often contain *, _ and # that markdown would reformat.',
                defaultValue: 'text',
                options: [
                    { value: 'text', label: 'Plain text' },
                    { value: 'markdown', label: 'Markdown' },
                ],
            },
            maxMessages: {
                ref: 'chatbox.maxMessages',
                type: 'number',
                label: 'Maximum messages',
                description:
                    'Counts rows: a message to several recipients uses one row per recipient. ' +
                    'Rows beyond this are not fetched; a banner reports the shortfall. ' +
                    'Large conversations are better filtered than rendered.',
                defaultValue: 5000,
                min: 1,
                max: 50000,
            },
            virtualize: {
                ref: 'chatbox.virtualize',
                type: 'boolean',
                component: 'switch',
                label: 'Virtualize long conversations',
                description:
                    'Draws only the messages near the part of the conversation on screen, so a long ' +
                    'one stays quick to scroll. An image or PDF export always draws every message.',
                defaultValue: true,
                options: ON_OFF,
            },
        },
    };
}

export default behaviourSection;
