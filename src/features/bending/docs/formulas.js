// Формулы методики — одни на всех языках: изменение модели правится здесь один раз. Текст к ним — на страницах
// HeatingMethodologyPage{De,En,Uk,Ru}.js
export const FORMULAS = {
    conduction: String.raw`\rho\,c_p(T)\,\frac{\partial T}{\partial t}=\frac{\partial}{\partial x}\!\left(\lambda\,\frac{\partial T}{\partial x}\right)+\frac{\partial}{\partial y}\!\left(\lambda\,\frac{\partial T}{\partial y}\right)`,
    heatCapacity: String.raw`H_{ex}(T)=\begin{cases}0, & T\le T_1\\[2pt] \dfrac{\Delta c_p}{2w}\,(T-T_1)^2, & T_1<T<T_2\\[6pt] \Delta c_p\,(T-T_g), & T\ge T_2\end{cases}\qquad \bar c_p=c_{p0}+\frac{H_{ex}(T^{\,n+1})-H_{ex}(T^{\,n})}{T^{\,n+1}-T^{\,n}}`,
    heaterTemperature: String.raw`T_h(t)=T_a+k_h\,(T_{reg}-T_a)+A\,\frac{\arcsin\!\big(s\,\sin(2\pi\,(t+\varphi)/P)\big)}{\arcsin s}`,
    surfaceFlux: String.raw`q(y)=G\,\varepsilon_{eff}\,\sigma\,\big(F_h+c\,F_w\big)\big(T_h^4-T^4\big)+\varepsilon_{p,eff}\,\sigma\,F_p\big(T_p^4-T^4\big)+\varepsilon_s\,\sigma\,\big(1-F_h-F_w-F_p\big)\big(T_{sur}^4-T^4\big)+H(y)\,\big(T_{air}(y)-T\big)`,
    viewFactors: String.raw`F_j(y)=\tfrac12\sum_{k:\;j_k=j}\big(\sin\varphi_{k+1}-\sin\varphi_k\big),\qquad j\in\{h,\,w,\,p\},\qquad \varepsilon_{eff}=\Big(\tfrac1{\varepsilon_h}+\tfrac1{\varepsilon_s}-1\Big)^{-1},\quad \varepsilon_{p,eff}=\Big(\tfrac1{\varepsilon_p}+\tfrac1{\varepsilon_s}-1\Big)^{-1}`,
    profileTemperature: String.raw`T_p=T_{air}+\beta\,\big(\bar T_h-T_{air}\big)`,
    gainLimit: String.raw`G\ \le\ \frac{\varepsilon_s}{\varepsilon_{eff}}\,\min_y\frac{F_h(y)+F_w(y)}{F_h(y)+c\,F_w(y)}`,
    hotAir: String.raw`w(y)=\begin{cases}1, & y\le a\\[2pt] \tfrac12\big(1+\cos\frac{\pi\,(y-a)}{c\,h}\big), & a<y<a+c\,h\\[4pt] 0, & y\ge a+c\,h\end{cases}\qquad \begin{aligned}H&=w\,h_b+(1-w)\,h_a\\ T_{air}&=w\,T_h+(1-w)\,T_a\end{aligned}`,
    pauseFlux: String.raw`q=h_p\,\big(T_a-T\big)+\varepsilon_s\,\sigma\,\big(T_{sur}^4-T^4\big)`,
    minCriterion: String.raw`\min_{x}\,T\big(x,\,0,\,t_{heat}\big)=T_{target},\qquad T_{target}^{\,default}=\tfrac12\big(T_{f,min}+T_{f,max}\big)`,
    bendZone: String.raw`b=\max\Big\{\,y:\ \min_{x}\,T\big(x,\,y,\,t_{bend}\big)\ \ge\ T_{f,min}\Big\}`,
    // R_k — неточность оценки на пробной сетке k (1 — самая частая), Δ_k — расхождение результатов на сетках k и k + 1
    errorBound: String.raw`\begin{aligned}e_{\Sigma}&=\sqrt{r_x^2+r_y^2+r_t^2}+e_{Pic}\\[4pt] r_t&=\widehat{|e_{t2}|}\\[4pt] r_x,\,r_y:\quad R_1&=\frac{\Delta_1}{2^{\,p}-1},\quad 1\le p\le 2\\[2pt] R_{k+1}&=R_k+\Delta_k\end{aligned}`,
    timeError: String.raw`\Delta t = \frac{|e|}{\dot T},\qquad \Delta b = \frac{|e|}{\left|\partial T/\partial y\right|}`
};
