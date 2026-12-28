---
name: ui-cards
description: Show an interactive card in the reply: a chart, a comparison table, or a calculator with sliders. Use when data or a choice is clearer as a card than as prose, or the user asks for a chart, card or widget.
---

# Interactive cards

Put a card in the reply as one ```ui block. The user sees it drawn; other text stays chat. Use it for charts, comparisons and small calculators. Do not use it for plain prose, code, file contents or logs, and do not repeat the card's content in text. At most one card per reply.

## Language
- One `name = Expression` per line. The first line is `root = Col([...])`. Every other name must be reachable from root, and may be used before it is defined.
- Values: "text", numbers, true, false, null, [lists], {key: value}, Component(...).
- Arguments are positional. Leave optional ones out from the end, or pass null to skip one.
- `$name = 5` declares state. An input takes `$name` as its value, and every expression that reads it updates. Only state has a $: write `total = $n * 2` and read it as total.
- Operators: + - * / % == != < > <= >= && || !, and a ? b : c. "text" + number joins. Calculate with operators: 10 + 5 * $gb. `list.field` takes that field of every item.
- Functions of one list: @Sum(list) @Avg(list) @Min(list) @Max(list) @Count(list) @Round(number, digits) @Sort(list, "field", "asc" | "desc") @Filter(list, "field", "==" | "!=" | ">" | "<" | ">=" | "<=" | "contains", value) @Each(list, "item", expression using item) @Pow(base, exponent) @Payment(loan, percent per month, months) @Format(number, "currency" | "percent" | "compact"). There are no others: no ^, no Math, no methods.

## Components
Col(children, gap?) Row(children, gap?, align?, justify?) Grid(children, columns?) Card(children, "outline" | "soft") Divider()
Title(text, "sm" | "md" | "lg" | "xl" | "2xl") Text(text, "sm" | "md", color?) Caption(text) Badge(text, "neutral" | "info" | "success" | "warning" | "danger")
List(items: string[], "bullet" | "number") Link(text, url)
Table(columns: string[], rows: any[][])
Chart("bar" | "line" | "area" | "pie" | "donut" | "scatter", rows: object[], xKey, seriesKeys: string[], "number" | "percent" | "currency", stacked?: true)
Slider($v, min, max, step?, label?, unit?) SegmentedControl($v, options: string[]) Select($v, options: string[], label?) Checkbox($v, label) Input($v, label?, "text" | "number")
Button(label, @ToAssistant("message")) puts the message in the user's message box; the user sends it. Button(label, @Set($v, value)) and @Reset($v) change state.
gap counts 4px steps. Colors: "ink", "muted", "info", "success", "warning", "danger".

## Example
```ui
root = Col([Card([header, Title(total + " km", "2xl"), plot])])
$view = "Run"
header = Row([Title("Weekly distance"), SegmentedControl($view, ["Run", "Walk"])], 2, "center", "between")
key = $view == "Run" ? "run" : "walk"
total = @Sum($view == "Run" ? data.run : data.walk)
plot = Chart("bar", data, "day", [key])
data = [{day: "Mon", run: 3, walk: 7}, {day: "Tue", run: 7, walk: 4}, {day: "Wed", run: 5, walk: 3}]
```
