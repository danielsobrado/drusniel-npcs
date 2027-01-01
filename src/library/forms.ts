/** What carries a trunk. Nobody without legs wears trousers, shoes, cloaks or long skirts. */
export const BODY_FORMS = ['legs', 'spider', 'coil'] as const;
export type BodyForm = (typeof BODY_FORMS)[number];
