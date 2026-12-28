import i18n, { changeLanguage } from "../../../shared/i18n";
import { modelMessage } from "./modelMessage";

const MESSAGES = [
    { code: "notReached", params: { limitS: 600, what: "min", value: 101.5, target: 125 } },
    { code: "notReachedMean", params: { limitS: 600, target: 125 } },
    { code: "overheated", params: { side: "top", value: 191.2, timeS: 108, limit: 180 } },
    { code: "decomposition", params: { limit: 180 } },
    { code: "tooExpensive" }, { code: "unstable" }, { code: "badInput" }, { code: "failed" },
    { code: "nearEquilibrium", params: { seconds: 12 } },
    { code: "outsideForming", params: { min: 104.2, max: 143.1, formMin: 110, formMax: 140 } },
    { code: "radiationGain", params: { gain: 2.5, heater: "bottom", limit: 1.72 } },
    { code: "domainWidth", params: { width: 60 } },
    { code: "errorExceeds", params: { error: 0.162, limit: 0.15 } },
    { code: "timeErrorExceeds", params: { error: 0.61, limit: 0.5 } }
];

test.each(["en", "de", "uk"])("%s: каждое сообщение модели переведено и заполнено", async (language) => {
    await changeLanguage(language);
    for (const message of MESSAGES) {
        const text = modelMessage(i18n.t, message);
        expect(text).not.toMatch(/{{|\b(status|heating)\.\w|undefined/);
    }
});

test("числа и длительность — в записи языка", async () => {
    await changeLanguage("de");
    expect(modelMessage(i18n.t, MESSAGES[2])).toContain("nach 1min 48s Heizzeit 191,2 °C");
});
