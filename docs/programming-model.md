<!--
Stackra file contract:
Purpose: the programming model v3.1 at work in this project: one feature end to end, how a service
         reaches another service, and how clients and sites consume the services. Kept from the
         retired docs app's programming-model guide when the app was removed.
Boundary: orientation only; the rules themselves are AGENTS.md and Stackra's ADRs, and the
          framework's own guide is docs.stackra.figentra.com. The code is illustrative (an orders
          module in a service you add, `services/<name>`); the `notes` module of
          `services/example` is the working instance.
Runtime: none (documentation)
Governing contract: Stackra ADR 0294 (as amended by programming model v3.1, AGENTS.md) and 0305 to
                    0309, ADR 0441 (product repositories), ADR 0260 (clients)
-->

# The programming model at work

> Actions are the only behaviour; everything else reaches, extends, schedules or reacts to one.

The grammar, the group folders, the kind table and the rules are in [AGENTS.md](../AGENTS.md). This
page shows them together: one feature across its files, then how a service reaches another service,
then how clients and sites consume the services.

## A feature, end to end

| Step                       | File in `services/<name>/src/modules/`                             | Form                                                                     |
| -------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| the permission             | `orders/access/order.permissions.ts`                               | `extends Permissions`, `static readonly cancel = Permission.L2`          |
| the record rule            | `orders/access/order.policy.ts`                                    | `extends Policy<Order>`, one method per verb                             |
| the event                  | `orders/events/order-paid.event.ts`                                | `extends IntegrationEvent({ name: "order.paid" })`                       |
| the wire shapes            | `orders/schemas/create-order-input.schema.ts`, `-output.schema.ts` | `extends Schema`, one class per file                                     |
| the action                 | `orders/actions/create-order.action.ts`                            | `extends Action({ key: "order.create", tool: true, intent: true })`      |
| the long work behind it    | `orders/workflows/create-order.workflow.ts`                        | `extends Workflow<CreateOrderInput>({ timeout })`, step methods          |
| the place others extend    | `orders/extensions/order.extension-point.ts`                       | `extends ExtensionPoint`, `before` and `after` slots                     |
| another module's extension | `loyalty/extensions/redeem-points.extension.ts`                    | `extends Extension<OrderExtensionPoint["adjustTotals"]>({ order: 200 })` |
| the reaction to an event   | `loyalty/listeners/earn-on-order-paid.listener.ts`                 | `extends Listener`, `handle(event: OrderPaid, ctx)`                      |
| the message to the buyer   | `orders/resources/order/order-receipt.notification.ts`             | `extends Notification({ category })`, `mail()` channel                   |
| the console screen         | `orders/resources/order/order.resource.ts`                         | `extends Resource<Order, OrderView>({ area, navigation, operations })`   |
| the dashboard numbers      | `orders/resources/order/order-stats.widget.ts`                     | `extends Widget<OrderStatsQuery>({ slot: Slots.Dashboard.Header })`      |
| what gen derived           | `services/<name>/.stackra/gen/wiring.ts`, `stackra.manifest.json`  | generated, never edited                                                  |

```ts
// orders/actions/cancel-order.action.ts (abridged)
export class CancelOrderAction extends Action({
  key: "order.cancel",
  actors: [ActorKind.User, ActorKind.Agent, ActorKind.Service],
  tool: true,
}) {
  private readonly orders: OrderService;

  /** @param orders - reads and transitions the order. */
  constructor(orders: OrderService) {
    super();
    this.orders = orders;
  }

  /** Cancels an unpaid order after the record policy allows it. */
  async handle(input: CancelOrderInput, ctx: ActionContext): Promise<CancelOrderOutput> {
    const order = await this.orders.findOneOrFail({ id: input.orderId });
    await ctx.authorize(order);
    this.orders.cancel(order, CancelReason.Staff);
    return CancelOrderOutput.create({ orderId: order.id, status: order.status });
  }
}
```

From that one class gen derives the wire key `orders.order.cancel@1`, the permission
`orders.order.cancel` (its risk is the `Permission.L2` on `OrderPermissions.cancel`, so a person
confirms and an agent needs approval), the route `PUT /orders/:orderId/cancel`, the MCP tool
`orders_order_cancel`, and the input and output schemas from the types of `handle`, which live in
`orders/schemas/cancel-order-input.schema.ts` and `cancel-order-output.schema.ts`.

An action reaches its callers through four typed surfaces, each defaulted from the key and the
actors and locked in the manifest: `endpoint` (on when a user or an agent may call it), `tool` (on
for queries, opt-in for actions), `job` (a queue or a cron) and `intent` (the palette and agents
find it by phrases in the lang files, `orders::actions.order.create.intents`, in every locale).
Confirmation follows the permission level; there is no `ux` option.

## Reaching another service

The consumer imports what it needs from `#stackra/clients/<service>` and receives the generated
client, `<Service>Client`, through its constructor. Three ways, one per question:
`client.x.y.call(input)` when you need the answer now; `client.x.y.queue(input)` (actions only) when
it must happen but you do not need the answer; a listener whose `handle` takes the producer's event
class (`event: PaymentCaptured`, imported from `#stackra/clients/payments`) when something happened.
The client is generated from the producer's committed `stackra.manifest.json`; the root runway's
topology picks its transport (in process, RPC or HTTP), and the calling code never changes. You
never import another service's code, tables or package.

## Clients and sites

In the product shape (Stackra ADR 0441) a product has no app member: its console, landing site and
mobile apps are entries under `surfaces:` and `mobile:` in the root `runway.yaml`, OS shells that
load the product's packages, and Runway builds them. A package's `react/` and `native/` entries
carry the screens. Every client consumes the services the same way: it imports a service's classes
by name from `#stackra/clients/<service>` (`CreateOrderAction`, `GetOrderQuery`, `OrderPaid`), and
gen writes one `.stackra/gen/clients/<service>.ts` for each service imported there, from that
service's committed manifest. Types come from the class, `ActionInput<typeof CreateOrderAction>`
(from `@stackra/clients`), never from a hand-written type. Routes are keyed by their snake_case
route key in `#stackra/routes`.

Strings live in `assets/lang/<locale>/<namespace>.json`; `en` and `ar` are the base locales, and the
regional overlays `en-US` and `ar-SA` (`Locale.EnUs`, `Locale.ArSa`) hold only the keys that differ.
`@stackra/i18n` resolves the fallback, `src/config/i18n.config.ts` lists the locales and the URL
strategy, and gen merges and checks the files.
