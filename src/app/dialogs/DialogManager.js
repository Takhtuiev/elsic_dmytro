import React, { useEffect, useRef } from "react";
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
import PartsContent from "../../features/bending/settings/PartsContent";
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
    parts: PartsContent,
};

// Подпись основной кнопки: справочник — выбор для расчёта, правка — запись в базу,
// параметры симуляции — применение к расчёту, список деталей — открыть деталь; профили коробов
// выбираются в станке, их окно только закрывается
const applyLabels = {
    material: "Select",
    machine: "Select",
    box: "Close",
    simulation: "Apply",
    parts: "Open"
};

// Окна справочников шире окон правки ровно на список слева (200 px и поля): свойства справа занимают ту же
// ширину и стоят на тех же местах, что в окне правки
const LIBRARY_DIALOG_WIDTH = 1153;
const paperWidths = { material: LIBRARY_DIALOG_WIDTH, machine: LIBRARY_DIALOG_WIDTH, box: LIBRARY_DIALOG_WIDTH };

export default function DialogManager() {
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
            applyLabel={applyLabels[dialog.dialogType] ?? "Save"}
            paperWidth={paperWidths[dialog.dialogType]}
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
