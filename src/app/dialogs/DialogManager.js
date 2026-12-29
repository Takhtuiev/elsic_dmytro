import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDispatch, useSelector } from "react-redux";

import MyDialog from "./MyDialog";

import {
    selectCurrentDialog,
    selectDialogStack,
    updateDialogDraft,
    closeDialog
} from "../store/dialogSlice";

import MaterialContent from "../../features/bending/settings/MaterialContent";
import MaterialEditContent from "../../features/bending/settings/MaterialEditContent";
import MachineContent from "../../features/bending/settings/MachineContent";
import SimulationContent from "../../features/bending/settings/SimulationContent";
import MachineEditContent from "../../features/bending/settings/MachineEditContent";
import PartEditContent, { partProblem, partSaveProblem } from "../../features/bending/parts/PartEditContent";
import BoxProfileContent from "../../features/bending/settings/BoxProfileContent";
import BoxProfileEditContent from "../../features/bending/settings/BoxProfileEditContent";

const dialogContent = {
    material: MaterialContent,
    "material-edit": MaterialEditContent,
    "material-new": MaterialEditContent,
    machine: MachineContent,
    "machine-edit": MachineEditContent,
    "machine-new": MachineEditContent,
    box: BoxProfileContent,
    "box-edit": BoxProfileEditContent,
    "box-new": BoxProfileEditContent,
    simulation: SimulationContent,
    "part-edit": PartEditContent,
    "part-new": PartEditContent
};

// Подпись основной кнопки: справочник — выбор для расчёта, правка — запись в базу,
// параметры симуляции — применение к расчёту; профили коробов
// выбираются в станке, их окно только закрывается
const applyLabels = {
    material: "common.select",
    machine: "common.select",
    box: "common.close",
    simulation: "common.apply"
};

// Деталь можно и сохранить в базу, и только применить к расчёту. Что этому мешает — по черновику (null — ничего)
const PART_ACTIONS = { saveProblem: partSaveProblem, applyProblem: partProblem };
const extraActions = { "part-edit": PART_ACTIONS, "part-new": PART_ACTIONS };

export default function DialogManager() {
    const { t } = useTranslation();
    const dispatch = useDispatch();

    const dialog = useSelector(selectCurrentDialog);
    const stack = useSelector(selectDialogStack);

    const previousStackLength = useRef(0);
    const historyDepth = useRef(0);

    // Флаг: назад пошел именно браузер/смартфон
    const browserBack = useRef(false);

    // СЧЕТЧИК: сколько событий popstate мы сами спровоцировали через history.go(-count)
    const expectedProgrammaticPops = useRef(0);

    /*
     * 1. Синхронизация Redux stack -> browser history.
     */
    useEffect(() => {
        const currentLength = stack.length;
        const previousLength = previousStackLength.current;

        // Открылись новые Dialog
        if (currentLength > previousLength) {
            const count = currentLength - previousLength;

            for (let i = 0; i < count; i++) {
                window.history.pushState(
                    {
                        ...(window.history.state || {}),
                        bendingDialog: true
                    },
                    ""
                );
                historyDepth.current += 1;
            }
        }

        // Dialog закрылся
        if (currentLength < previousLength) {
            const count = previousLength - currentLength;

            if (browserBack.current) {
                // Закрытие пришло из popstate (физическая кнопка назад)
                browserBack.current = false;
                historyDepth.current = Math.max(0, historyDepth.current - count);
            } else {
                // Закрытие из UI (Крестик / Cancel / Save)
                historyDepth.current = Math.max(0, historyDepth.current - count);

                // Фиксируем, что следующие N событий popstate — наши технические
                expectedProgrammaticPops.current += count;

                window.history.go(-count);
            }
        }

        previousStackLength.current = currentLength;
    }, [stack.length]);

    /*
     * 2. Обработка системной кнопки Back / браузерной Back.
     */
    useEffect(() => {
        const handlePopState = () => {
            // Если это наш собственный программный переход — уменьшаем счетчик и игнорируем
            if (expectedProgrammaticPops.current > 0) {
                expectedProgrammaticPops.current -= 1;
                return;
            }

            // Если в истории есть наши диалоги и в редюсере что-то лежит
            if (historyDepth.current > 0 && stack.length > 0) {
                browserBack.current = true;
                dispatch(closeDialog());
            }
        };

        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, [dispatch, stack.length]); // stack.length в dependency необходим для актуального состояния в обработчике

    if (!dialog) {
        return null;
    }

    const Content = dialogContent[dialog.dialogType];

    if (!Content) {
        console.error(`Unknown dialog type: ${dialog.dialogType}`);
        return null;
    }

    const actions = extraActions[dialog.dialogType];

    return (
        <MyDialog
            // своё окно — свой черновик: открытое поверх окно не получает черновик нижнего
            key={`${stack.length}:${dialog.id}`}
            open
            title={dialog.title}
            value={dialog.draft}
            onChange={value => dispatch(updateDialogDraft(value))}
            onClose={() => dispatch(closeDialog())}
            onApply={value => dispatch(closeDialog({ value }))}
            applyLabel={t(applyLabels[dialog.dialogType] ?? "common.save")}
            saveDisabled={Boolean(actions?.saveProblem(t, dialog.draft))}
            secondaryAction={actions && {
                label: t("common.apply"),
                disabled: Boolean(actions.applyProblem(t, dialog.draft)),
                onClick: value => dispatch(closeDialog({ value, onlyApply: true }))
            }}
            renderContent={({ value, onChange }) => (
                <Content
                    {...dialog.data}
                    value={value}
                    onChange={onChange}
                />
            )}
        />
    );
}
