
// fy_reset_20261216 清除旧顾客信息
if(localStorage.getItem('fy_reset')!=='20261216'){['fy_account','fy_phone','fy_name','fy_token','fy_pass','fy_chat_id'].forEach(k=>localStorage.removeItem(k));localStorage.setItem('fy_reset','20261216');}
/**
 * 羽毛球穿线服务预约 - 前端脚本 (华丽版)
 * 包含：预约表单逻辑 + 羽毛球粒子系统 + 点击特效 + 鼠标跟踪
 */

(function () {
    'use strict';

    // ============================================
    // 预约表单逻辑
    // ============================================
    const SITE_CONFIG = window.SITE_CONFIG || {};
    const SITE = SITE_CONFIG.site || {};
    const NOTICES = SITE_CONFIG.notices || {};
    const PRICING = SITE_CONFIG.pricing || {};
    const SCHEDULE = SITE_CONFIG.schedule || {};
    const SERVICE = SITE_CONFIG.service || {};

    const WEB3FORMS_ACCESS_KEY = (SITE_CONFIG.integrations && SITE_CONFIG.integrations.web3formsKey) || '1b796361-dea0-4063-8009-8dafc14ed7f6';
    const LABOR_PRICE = toNumber(PRICING.labor, 20);
    const STRING_OPTIONS = indexByKey(PRICING.strings, [
        {"key":"vbs66n","name":"胜利 VBS66N","price":28},
        {"key":"xb63","name":"YONEX XB63","price":50},
        {"key":"bg80","name":"YONEX BG80","price":38},
        {"key":"bg80power","name":"YONEX BG80 POWER","price":45},
        {"key":"liningN65","name":"李宁 N65","price":36},
        {"key":"liningNo1","name":"李宁一号线","price":33},
        {"key":"ex63","name":"卡琳 EX63","price":18},
        {"key":"ion63","name":"杜力臣 ION63","price":35},
        {"key":"js63","name":"熏风 JS63","price":24}
    ]);
    const GROMMET_OPTIONS = indexByKey(PRICING.grommets, [
        { key: 'none', name: '不需要更换', price: 0 },
        { key: 'partial', name: '局部换护线管（≤8个）', price: 3 },
        { key: 'half', name: '更换一半护线管', price: 7 },
        { key: 'full', name: '更换全套护线管', price: 12 },
    ]);
    const GRIP_OPTIONS = indexByKey(PRICING.grips, [
        { key: 'purui7c', name: '浦锐 7C', price: 3.5 },
        { key: 'huameiAce102', name: '华美 ACE102', price: 2.5 },
        { key: 'yonex102c', name: 'YONEX 102C', price: 10 },
        { key: 'victorGr1', name: '胜利 GR1', price: 4 },
        { key: 'victorGr223', name: '胜利 GR223', price: 8 },
    ]);

    const form = document.getElementById('bookingForm');
    const racketCount = document.getElementById('racketCount');
    const racketDetailsContainer = document.getElementById('racketDetailsContainer');
    const submitBtn = document.getElementById('submitBtn');
    const btnText = submitBtn.querySelector('.btn-text');
    const btnLoading = submitBtn.querySelector('.btn-loading');
    const successMsg = document.getElementById('successMessage');
    const successOrderNumber = document.getElementById('successOrderNumber');
    const errorMsg = document.getElementById('errorMessage');
    const errorText = document.getElementById('errorText');

    const stringModal = document.getElementById('stringModal');
    const stringModalError = document.getElementById('stringModalError');
    const confirmStringChoice = document.getElementById('confirmStringChoice');
    const cancelStringChoice = document.getElementById('cancelStringChoice');

    const gripModal = document.getElementById('gripModal');
    const gripModalError = document.getElementById('gripModalError');
    const confirmGripChoice = document.getElementById('confirmGripChoice');
    const cancelGripChoice = document.getElementById('cancelGripChoice');

    const orderReviewModal = document.getElementById('orderReviewModal');
    const orderReviewContent = document.getElementById('orderReviewContent');
    const editOrderBtn = document.getElementById('editOrderBtn');
    const confirmSubmitBtn = document.getElementById('confirmSubmitBtn');

    let activeRacketIndex = null;
    let activeGripRacketIndex = null;
    let pendingOrder = null;

    applySiteContent();

    const validators = {
        name: { validate: (v) => v.trim().length >= 2, message: '请输入至少 2 个字的姓名' },
        contact: {
            validate: (v) => /^1\d{10}$/.test(v.replace(/\D/g, '')),
            message: '请输入正确的11位手机号码',
        },
        confirmContact: {
            validate: (v) =>
                /^1\d{10}$/.test(v.replace(/\D/g, '')) &&
                v.replace(/\D/g, '') === document.getElementById('contact').value.replace(/\D/g, ''),
            message: '两次输入的手机号码不一致，请重新确认',
        },
        racketCount: { validate: (v) => Number.isInteger(Number(v)) && Number(v) >= 1, message: '请选择穿线拍数' },
        dropoffDate: { validate: (v) => v !== '', message: '请选择送拍日期' },
        dropoffTime: { validate: (v) => v !== '', message: '请选择送拍时间' },
        pickupDate: { validate: (v) => v !== '', message: '请选择取拍日期' },
        pickupTime: { validate: (v) => v !== '', message: '请选择取拍时间' },
    };

    ['contact', 'confirmContact'].forEach((fieldName) => {
        document.getElementById(fieldName).addEventListener('input', (event) => {
            event.target.value = event.target.value.replace(/\D/g, '').slice(0, 11);
        });
    });

    Object.keys(validators).forEach((fieldName) => {
        const el = document.getElementById(fieldName);
        el.addEventListener('blur', () => validateField(fieldName));
        el.addEventListener('change', () => validateField(fieldName));
        el.addEventListener('input', () => {
            const errEl = document.querySelector(`.error-msg[data-for="${fieldName}"]`);
            if (errEl && errEl.textContent) validateField(fieldName);
        });
    });

    document.getElementById('contact').addEventListener('input', () => {
        const confirmContact = document.getElementById('confirmContact');
        if (confirmContact.value) validateField('confirmContact');
    });

    ['dropoffDate', 'dropoffTime', 'pickupDate', 'pickupTime'].forEach((fn) => {
        document.getElementById(fn).addEventListener('change', () => {
            if (fn === 'dropoffDate') updateDropoffTimeOptions();
            if (fn !== 'pickupTime') updatePickupTimeOptions();
            const allSel = ['dropoffDate', 'dropoffTime', 'pickupDate', 'pickupTime']
                .every((n) => document.getElementById(n).value);
            if (!allSel) return;
            const pt = document.getElementById('pickupTime');
            document.querySelector('.error-msg[data-for="pickupTime"]').textContent = '';
            pt.classList.remove('error');
            validatePickupInterval();
        });
    });

    racketCount.addEventListener('change', () => {
        validateField('racketCount');
        renderRacketCards(Number(racketCount.value));
    });

    racketDetailsContainer.addEventListener('change', (event) => {
        const sourceRadio = event.target.closest('input[data-role="string-source"]');
        const gripRadio = event.target.closest('input[data-role="grip-needed"]');

        if (gripRadio) {
            const card = gripRadio.closest('.racket-card');
            clearCardError(card, 'gripNeeded');
            card.querySelectorAll('input[data-role="grip-needed"]').forEach(r => r.classList.remove('error'));
            if (gripRadio.value === 'yes') {
                openGripModal(Number(card.dataset.index));
            } else {
                delete card.dataset.providedGrip;
                card.querySelector('[data-role="grip-summary"]').textContent = '已选择：不需要手胶。';
            }
            return;
        }

        if (event.target.matches('input[data-role="string-color"]')) {
            const c = event.target.closest('.racket-card');
            c.dataset.stringColor = event.target.value;
            clearCardError(c, 'stringColor');
            const opt = STRING_OPTIONS[c.dataset.providedString];
            if (opt) c.querySelector('[data-field="stringModel"]').value = opt.name + '（' + event.target.value + '）';
            return;
        }
        if (!sourceRadio) {
            if (event.target.matches('input[data-field="grommet"]')) {
                clearCardError(event.target.closest('.racket-card'), 'grommet');
            }
            return;
        }
        const card = sourceRadio.closest('.racket-card');
        clearCardError(card, 'stringSource');
        if (sourceRadio.value === 'provided') {
            openStringModal(Number(card.dataset.index));
        } else {
            resetCardForOwnString(card);
        }
    });

    racketDetailsContainer.addEventListener('input', (event) => {
        const field = event.target.dataset.field;
        if (!field) return;
        const card = event.target.closest('.racket-card');
        clearCardError(card, field);
        event.target.classList.remove('error');
    });

    confirmStringChoice.addEventListener('click', () => {
        const selected = document.querySelector('input[name="providedString"]:checked');
        if (!selected) { stringModalError.textContent = '请选择一种球线。'; return; }
        const card = getRacketCard(activeRacketIndex);
        if (!card) return;
        const option = STRING_OPTIONS[selected.value];
        if (option.stock === 0) { stringModalError.textContent = '这款球线暂时缺货，请选择其他球线。'; return; }
        card.dataset.providedString = selected.value;
        updateStringColorChoice(card, option);
        const modelInput = card.querySelector('[data-field="stringModel"]');
        modelInput.value = option.name + (stringColors(option).length === 1 ? '（' + stringColors(option)[0] + '）' : '');
        modelInput.readOnly = true;
        card.querySelector('[data-role="string-model-label"]').innerHTML = '球线品牌/型号 <span class="required">*</span>';
        card.querySelector('[data-role="string-model-hint"]').textContent =
            `已选择 ${option.name}，¥${option.price} / 条${option.stock === null ? '。' : `，现货 ${option.stock} 包/套。`}`;
        clearCardError(card, 'stringModel');
        stringModalError.textContent = '';
        closeModal(stringModal);
        activeRacketIndex = null;
    });

    cancelStringChoice.addEventListener('click', () => {
        const card = getRacketCard(activeRacketIndex);
        if (card && !card.dataset.providedString) {
            card.querySelector('input[data-role="string-source"][value="provided"]').checked = false;
        }
        stringModalError.textContent = '';
        closeModal(stringModal);
        activeRacketIndex = null;
    });

    confirmGripChoice.addEventListener('click', () => {
        const selected = document.querySelector('input[name="providedGrip"]:checked');
        if (!selected) {
            gripModalError.textContent = '请选择一种手胶。';
            return;
        }
        const card = getRacketCard(activeGripRacketIndex);
        if (!card) return;
        const option = GRIP_OPTIONS[selected.value];
        card.dataset.providedGrip = selected.value;
        card.querySelector('[data-role="grip-summary"]').textContent =
            `已选择：${option.name}，¥${formatMoney(option.price)} / 条。`;
        clearCardError(card, 'gripNeeded');
        gripModalError.textContent = '';
        closeModal(gripModal);
        activeGripRacketIndex = null;
    });

    cancelGripChoice.addEventListener('click', () => {
        const card = getRacketCard(activeGripRacketIndex);
        if (card && !card.dataset.providedGrip) {
            const yesRadio = card.querySelector('input[data-role="grip-needed"][value="yes"]');
            if (yesRadio) yesRadio.checked = false;
        }
        gripModalError.textContent = '';
        closeModal(gripModal);
        activeGripRacketIndex = null;
    });

    editOrderBtn.addEventListener('click', () => { closeModal(orderReviewModal); pendingOrder = null; });
    confirmSubmitBtn.addEventListener('click', submitConfirmedOrder);

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        clearAllErrors();
        let isValid = true;
        Object.keys(validators).forEach((fn) => { if (!validateField(fn)) isValid = false; });
        if (!validateRacketCards()) isValid = false;
        if (!validateDropoffFuture()) isValid = false;
        if (!validatePickupInterval()) isValid = false;
        if (!isValid) {
            const firstError = form.querySelector('.error');
            const msgs = Array.from(form.querySelectorAll('.error-msg, .racket-error')).map(e => e.textContent.trim()).filter(Boolean);
            if (msgs.length) alert('还不能提交：\n' + msgs.join('\n'));
            if (firstError) { firstError.scrollIntoView({ behavior: 'smooth', block: 'center' }); /* 不聚焦，避免页面放大 */ }
            return;
        }
        pendingOrder = buildOrderData();
        renderOrderReview(pendingOrder);
        openModal(orderReviewModal);
    });

    function renderRacketCards(count) {
        if (!count) { racketDetailsContainer.innerHTML = '<div class="racket-placeholder">请先选择穿线拍数</div>'; return; }
        racketDetailsContainer.innerHTML = Array.from({ length: count }, (_, i) => racketCardTemplate(i)).join('');
    }

    function racketCardTemplate(index) {
        const num = index + 1;
        return `<section class="racket-card" data-index="${index}">
            <h3>🏸 第 ${num} 支球拍</h3>
            <div class="form-group"><label>球拍品牌/型号 <span class="required">*</span></label><input type="text" data-field="racketModel" placeholder="如：YONEX 天斧100ZZ、李宁 风刃900" required><span class="racket-error" data-error-for="racketModel"></span></div>
            <div class="form-group"><label>球线来源 <span class="required">*</span></label><div class="radio-group"><label class="radio-label"><input type="radio" name="stringSource_${index}" value="self" data-role="string-source" required>自带球线</label><label class="radio-label"><input type="radio" name="stringSource_${index}" value="provided" data-role="string-source" required>需要提供球线</label></div><span class="racket-error" data-error-for="stringSource"></span></div>
            <div class="form-group"><label data-role="string-model-label">球线品牌/型号 <span class="required">*</span></label><input type="text" data-field="stringModel" placeholder="请先选择球线来源" required><span class="racket-error" data-error-for="stringModel"></span><small class="hint" data-role="string-model-hint">自带线请填写型号；需要提供请在弹窗选择。</small></div>
            <div class="form-group" data-role="string-color-group" hidden><label>球线颜色 <span class="required">*</span></label><div class="radio-group" data-role="string-color-options"></div><span class="racket-error" data-error-for="stringColor"></span></div>
            <div class="form-group"><label>是否需要更换护线管 <span class="required">*</span></label><div class="radio-group grommet-options">${grommetRadioOptions(index)}</div><span class="racket-error" data-error-for="grommet"></span><div class="grommet-tip">${NOTICES.grommetTip || ''}</div></div>
            <div class="form-group grip-form-group"><label>是否需要更换手胶 <span class="required">*</span></label><div class="radio-group"><label class="radio-label"><input type="radio" name="gripNeeded_${index}" value="no" data-role="grip-needed" required>不需要</label><label class="radio-label"><input type="radio" name="gripNeeded_${index}" value="yes" data-role="grip-needed" required>需要购买手胶</label></div><span class="racket-error" data-error-for="gripNeeded"></span><small class="grip-summary" data-role="grip-summary">请选择是否需要手胶。</small></div>
            <div class="form-group"><label>穿线磅数 (lbs) <span class="required">*</span></label><div class="tension-dual-row"><div class="tension-item"><span class="tension-label">横线</span><input type="number" data-field="tensionHorizontal" placeholder="如：25" min="16" max="35" step="0.5" required><span class="tension-suffix">lbs</span></div><span class="tension-sep">×</span><div class="tension-item"><span class="tension-label">竖线</span><input type="number" data-field="tensionVertical" placeholder="如：24" min="16" max="35" step="0.5" required><span class="tension-suffix">lbs</span></div></div><span class="racket-error" data-error-for="tension"></span><small class="hint">建议范围 20-30 磅，横线通常比竖线高 1-2 磅。</small></div>
        </section>`;
    }

    function stringColors(option) {
        return String((option && option.color) || '').split(/[,，、/]/).map(c => c.trim()).filter(Boolean);
    }

    function updateStringColorChoice(card, option) {
        const group = card.querySelector('[data-role="string-color-group"]');
        const box = card.querySelector('[data-role="string-color-options"]');
        const colors = stringColors(option);
        delete card.dataset.stringColor;
        if (colors.length <= 1) { group.hidden = true; box.innerHTML = ''; if (colors.length === 1) card.dataset.stringColor = colors[0]; return; }
        group.hidden = false;
        box.innerHTML = colors.map(c => '<label class="radio-label"><input type="radio" name="stringColor_' + card.dataset.index + '" value="' + escapeHtml(c) + '" data-role="string-color" required>' + escapeHtml(c) + '</label>').join('');
    }

    function resetCardForOwnString(card) {
        const cg = card.querySelector('[data-role="string-color-group"]'); if (cg) cg.hidden = true; delete card.dataset.stringColor;
        delete card.dataset.providedString;
        const mi = card.querySelector('[data-field="stringModel"]');
        mi.readOnly = false; mi.value = ''; mi.required = true; mi.placeholder = '必填：品牌、型号、颜色，如 YONEX BG80 白色';
        card.querySelector('[data-role="string-model-label"]').innerHTML = '自带球线详情 <span class="required">*</span>';
        card.querySelector('[data-role="string-model-hint"]').textContent = '选择自带球线时，必须填写球线详情（品牌、型号、颜色等）。';
        mi.focus();
    }


    /* 选线弹窗：滑动提示 + 滚轮折叠 + 彩色渐变粒子 */
    (function setupStringModalEffects() {
        const body = stringModal.querySelector('.string-modal-body');
        const hint = document.getElementById('stringScrollHint');
        const cardBox = stringModal.querySelector('.modal-card');
        if (!body || !hint || !cardBox) return;
        let lastTop = 0, lastSpawn = 0, ticking = false;
        function updateHint() {
            const canScroll = body.scrollHeight > body.clientHeight + 8;
            const atBottom = body.scrollTop + body.clientHeight >= body.scrollHeight - 24;
            hint.classList.toggle('hidden', !canScroll || atBottom || body.scrollTop > 60);
            body.classList.toggle('at-bottom', atBottom || !canScroll);
        }
        function spawnParticles(count) {
            const rect = cardBox.getBoundingClientRect();
            for (let i = 0; i < count; i++) {
                const el = document.createElement('span');
                el.className = 'string-particle';
                el.style.left = (16 + Math.random() * (rect.width - 32)) + 'px';
                el.style.top = (60 + Math.random() * (rect.height - 130)) + 'px';
                el.style.setProperty('--px', (Math.random() * 150 - 75) + 'px');
                el.style.setProperty('--py', (-50 - Math.random() * 110) + 'px');
                el.style.setProperty('--hue', String(Math.floor(Math.random() * 360)));
                const size = 5 + Math.random() * 11;
                el.style.width = size + 'px'; el.style.height = size + 'px';
                cardBox.appendChild(el);
                setTimeout(() => el.remove(), 1200);
            }
        }
        let cachedCards = null;
        function applyWheel() {
            ticking = false;
            if (!cachedCards) cachedCards = [...body.querySelectorAll('.choice-card')];
            const center = body.scrollTop + body.clientHeight / 2;
            const half = body.clientHeight / 2;
            let best = null, bestAbs = 99;
            for (const c of cachedCards) {
                const offset = (c.offsetTop + c.offsetHeight / 2 - center) / half;
                const clamped = offset < -1.15 ? -1.15 : offset > 1.15 ? 1.15 : offset;
                const abs = Math.abs(clamped);
                const scale = 1 - Math.min(abs, 1) * 0.13;
                c.style.transform = 'translateZ(0) rotateX(' + (clamped * -42).toFixed(1) + 'deg) scale(' + scale.toFixed(3) + ')';
                c.style.opacity = (1 - Math.min(abs, 1) * 0.38).toFixed(2);
                const input = c.querySelector('input[type=radio]');
                if (input && !input.disabled && abs < bestAbs) { bestAbs = abs; best = c; }
            }
            if (best && bestAbs < 0.35) {
                cachedCards.forEach(c => c.classList.toggle('wheel-selected', c === best));
                const input = best.querySelector('input[type=radio]');
                if (input && !input.checked) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
            }
        }
        function requestWheel() { if (!ticking) { ticking = true; requestAnimationFrame(applyWheel); } }
        body.addEventListener('scroll', () => {
            updateHint(); requestWheel();
            const now = Date.now();
            const delta = Math.abs(body.scrollTop - lastTop);
            lastTop = body.scrollTop;
            if (delta > 3 && now - lastSpawn > 90) { lastSpawn = now; spawnParticles(2); }
        }, { passive: true });
        new MutationObserver(() => { updateHint(); requestWheel(); }).observe(stringModal, { attributes: true, attributeFilter: ['style'] });
        setTimeout(() => { updateHint(); requestWheel(); }, 300);
    })();

    function openStringModal(index) {
        activeRacketIndex = index;
        const card = getRacketCard(index);
        const sv = card.dataset.providedString || '';
        document.querySelectorAll('input[name="providedString"]').forEach(r => { r.checked = r.value === sv; });
        stringModalError.textContent = '';
        openModal(stringModal);
        requestAnimationFrame(() => {
            const body = stringModal.querySelector('.string-modal-body');
            const target = stringModal.querySelector('input[name="providedString"]:checked')?.closest('.choice-card')
                || stringModal.querySelector('.choice-card');
            if (body && target) body.scrollTop = Math.max(0, target.offsetTop - body.clientHeight / 2 + target.offsetHeight / 2);
            body?.dispatchEvent(new Event('scroll'));
        });
    }

    function openGripModal(index) {
        activeGripRacketIndex = index;
        const card = getRacketCard(index);
        const savedValue = card.dataset.providedGrip || '';
        document.querySelectorAll('input[name="providedGrip"]').forEach(r => {
            r.checked = r.value === savedValue;
        });
        gripModalError.textContent = '';
        openModal(gripModal);
    }

    function validateRacketCards() {
        const cards = [...racketDetailsContainer.querySelectorAll('.racket-card')];
        if (!cards.length) return false;
        let allValid = true;
        cards.forEach(card => {
            ['racketModel', 'stringModel'].forEach(field => {
                const inp = card.querySelector(`[data-field="${field}"]`);
                if (inp.value.trim() === '') {
                    allValid = false;
                    const msgs = { racketModel: '请填写这支球拍的品牌与型号', stringModel: '请填写或选择球线型号' };
                    setCardError(card, field, msgs[field]); inp.classList.add('error');
                }
            });
            const src = card.querySelector('input[data-role="string-source"]:checked');
            if (src && src.value === 'self') {
                const detail = card.querySelector('[data-field="stringModel"]');
                if (detail.value.trim().length < 2) {
                    allValid = false;
                    setCardError(card, 'stringModel', '选择自带球线时，必须填写球线详情（品牌、型号、颜色等）');
                    detail.classList.add('error');
                }
            }
            if (!src) {
                allValid = false; setCardError(card, 'stringSource', '请选择这支球拍的球线来源');
                card.querySelectorAll('input[data-role="string-source"]').forEach(r => r.classList.add('error'));
            } else if (src.value === 'provided' && !card.dataset.providedString) {
                allValid = false; setCardError(card, 'stringSource', '请在弹窗中选择需要提供的球线');
            } else if (src.value === 'provided' && stringColors(STRING_OPTIONS[card.dataset.providedString]).length > 1 && !card.dataset.stringColor) {
                allValid = false; setCardError(card, 'stringColor', '请选择球线颜色');
            } else if (src.value === 'provided' && STRING_OPTIONS[card.dataset.providedString] && STRING_OPTIONS[card.dataset.providedString].stock === 0) {
                allValid = false; setCardError(card, 'stringSource', '所选球线暂时缺货，请重新选择');
            }
            const grom = card.querySelector('input[data-field="grommet"]:checked');
            if (!grom) {
                allValid = false; setCardError(card, 'grommet', '请选择这支球拍是否更换护线管');
                card.querySelectorAll('input[data-field="grommet"]').forEach(r => r.classList.add('error'));
            }
            const gripNeeded = card.querySelector('input[data-role="grip-needed"]:checked');
            if (!gripNeeded) {
                allValid = false;
                setCardError(card, 'gripNeeded', '请选择这支球拍是否需要更换手胶');
                card.querySelectorAll('input[data-role="grip-needed"]').forEach(r => r.classList.add('error'));
            } else if (gripNeeded.value === 'yes' && !card.dataset.providedGrip) {
                allValid = false;
                setCardError(card, 'gripNeeded', '请在弹窗中选择需要购买的手胶');
                card.querySelectorAll('input[data-role="grip-needed"]').forEach(r => r.classList.add('error'));
            }
            const hz = card.querySelector('[data-field="tensionHorizontal"]');
            const vt = card.querySelector('[data-field="tensionVertical"]');
            const hv = Number(hz.value), vv = Number(vt.value);
            if (!hz.value || !vt.value || hv < 16 || hv > 35 || vv < 16 || vv > 35) {
                allValid = false; setCardError(card, 'tension', '横线和竖线磅数均须填写 16-35 之间的数值');
                if (!hz.value || hv < 16 || hv > 35) hz.classList.add('error');
                if (!vt.value || vv < 16 || vv > 35) vt.classList.add('error');
            }
        });
        return allValid;
    }

    function buildOrderData() {
        const rackets = [...racketDetailsContainer.querySelectorAll('.racket-card')].map((card, i) => {
            const src = card.querySelector('input[data-role="string-source"]:checked');
            const gv = card.querySelector('input[data-field="grommet"]:checked').value;
            const grommet = GROMMET_OPTIONS[gv];
            const suppliedString = src.value === 'provided' ? STRING_OPTIONS[card.dataset.providedString] : null;
            const sp = suppliedString ? suppliedString.price : 0;
            const gripNeeded = card.querySelector('input[data-role="grip-needed"]:checked').value;
            const selectedGrip = gripNeeded === 'yes' ? GRIP_OPTIONS[card.dataset.providedGrip] : null;
            const gripPrice = selectedGrip ? selectedGrip.price : 0;
            return {
                number: i + 1,
                racketModel: card.querySelector('[data-field="racketModel"]').value.trim(),
                stringSource: src.value === 'self' ? '自带球线' : '需要提供球线',
                stringModel: card.querySelector('[data-field="stringModel"]').value.trim(),
                stringKey: src.value === 'provided' ? (card.dataset.providedString || '') : '',
                stringPrice: sp,
                grommetReplace: grommet.name,
                grommetPrice: grommet.price,
                gripNeeded: gripNeeded === 'yes' ? '需要' : '不需要',
                gripModel: selectedGrip ? selectedGrip.name : '无',
                gripPrice,
                tensionHorizontal: `${card.querySelector('[data-field="tensionHorizontal"]').value} lbs`,
                tensionVertical: `${card.querySelector('[data-field="tensionVertical"]').value} lbs`,
                laborPrice: LABOR_PRICE,
                subtotal: LABOR_PRICE + grommet.price + sp + gripPrice,
            };
        });
        const laborTotal = LABOR_PRICE * rackets.length;
        const grommetTotal = rackets.reduce((s, r) => s + r.grommetPrice, 0);
        const stringTotal = rackets.reduce((s, r) => s + r.stringPrice, 0);
        const gripTotal = rackets.reduce((s, r) => s + r.gripPrice, 0);
        const hasVoucher = document.querySelector('input[name="hasVoucher"]:checked')?.value === '有';
        const voucherDiscount = hasVoucher ? Math.min(20, laborTotal) : 0;
        return {
            orderNumber: generateOrderNumber(),
            name: document.getElementById('name').value.trim(),
            contact: document.getElementById('contact').value.trim(),
            racketCount: rackets.length, rackets,
            dropoffDate: document.getElementById('dropoffDate').value,
            dropoffTime: document.getElementById('dropoffTime').value || '未指定',
            pickupDate: document.getElementById('pickupDate').value,
            pickupTime: document.getElementById('pickupTime').value || '未指定',
            notes: document.getElementById('notes').value.trim() || '无',
            laborTotal, grommetTotal, stringTotal, gripTotal, hasVoucher, voucherDiscount,
            totalAmount: laborTotal + grommetTotal + stringTotal + gripTotal - voucherDiscount,
            paymentMethod: '取拍时当面结清',
            orderTime: new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
        };
    }

    function renderOrderReview(order) {
        const racketSections = order.rackets.map(racket => `<div class="review-racket">
            <h4>第 ${racket.number} 支球拍 · 小计 ¥${formatMoney(racket.subtotal)}</h4>
            ${reviewRows([['球拍型号', racket.racketModel], ['球线来源', racket.stringSource], ['球线型号', racket.stringModel], ['穿线磅数', `横线 ${racket.tensionHorizontal} / 竖线 ${racket.tensionVertical}`], ['护线管', racket.grommetReplace], ['手胶', racket.gripNeeded === '需要' ? `${racket.gripModel}（¥${formatMoney(racket.gripPrice)}）` : '不需要'], ['本拍费用', `手工 ¥${formatMoney(racket.laborPrice)} + 护线管 ¥${formatMoney(racket.grommetPrice)} + 球线 ¥${formatMoney(racket.stringPrice)} + 手胶 ¥${formatMoney(racket.gripPrice)}`]])}
        </div>`).join('');
        orderReviewContent.innerHTML = `<div class="order-number">订单号：${escapeHtml(order.orderNumber)}</div>
            <div class="review-section">${reviewRows([['客户姓名', order.name], ['联系方式', order.contact], ['球拍数量', `${order.racketCount} 支`], ['送拍时间', `${order.dropoffDate} ${order.dropoffTime}`], ['取拍时间', `${order.pickupDate} ${order.pickupTime}`], ['备注', order.notes]])}</div>
            ${racketSections}
            <h4>费用汇总</h4>
            <div class="review-section fee-section">
                ${reviewRows([['穿线手工费', `¥${formatMoney(order.laborTotal)}`], ['护线管费用', `¥${formatMoney(order.grommetTotal)}`], ['球线费用', `¥${formatMoney(order.stringTotal)}`], ['手胶费用', `¥${formatMoney(order.gripTotal)}`], ['穿线服务兑换券', order.hasVoucher ? `有，抵扣 ¥${formatMoney(order.voucherDiscount)}` : '没有']])}
                <div class="review-row total-row"><span>总金额</span><strong>¥${formatMoney(order.totalAmount)}</strong></div>
            </div>`;
    }

    function reviewRows(rows) {
        return rows.map(([l, v]) => `<div class="review-row"><span>${escapeHtml(l)}</span><strong>${escapeHtml(String(v))}</strong></div>`).join('');
    }

    async function submitConfirmedOrder() {
        if (!pendingOrder) return;
        updateDropoffTimeOptions(); updatePickupTimeOptions();
        if (!['dropoffDate','dropoffTime','pickupDate','pickupTime'].every(fn => validateField(fn)) || !validateDropoffFuture() || !validatePickupInterval()) {
            closeModal(orderReviewModal); pendingOrder = null;
            const fe = form.querySelector('.error');
            if (fe) { fe.scrollIntoView({ behavior: 'smooth', block: 'center' }); /* 不聚焦 */ }
            return;
        }
        confirmSubmitBtn.disabled = true; confirmSubmitBtn.textContent = '提交中...'; setLoading(true);
        const order = pendingOrder;
        const racketText = order.rackets.map(r => [
            `【第 ${r.number} 支球拍】`, `球拍型号：${r.racketModel}`, `球线来源：${r.stringSource}`,
            `球线型号：${r.stringModel}`,
            `穿线磅数：横线 ${r.tensionHorizontal} / 竖线 ${r.tensionVertical}`,
            `护线管：${r.grommetReplace}`,
            `手胶：${r.gripNeeded === '需要' ? `${r.gripModel}（¥${formatMoney(r.gripPrice)}）` : '不需要'}`,
            `本拍费用：手工 ¥${formatMoney(r.laborPrice)} + 护线管 ¥${formatMoney(r.grommetPrice)} + 球线 ¥${formatMoney(r.stringPrice)} + 手胶 ¥${formatMoney(r.gripPrice)} = ¥${formatMoney(r.subtotal)}`,
        ].join('\n')).join('\n\n');
        const message = [
            '🏸 羽毛球穿线预约订单', `订单号码：${order.orderNumber}`, '',
            `下单时间：${order.orderTime}`, `客户姓名：${order.name}`, `联系方式：${order.contact}`,
            `球拍数量：${order.racketCount} 支`, '', racketText, '',
            `送拍时间：${order.dropoffDate} ${order.dropoffTime}`,
            `取拍时间：${order.pickupDate} ${order.pickupTime}`, `备注：${order.notes}`, '',
            '【费用汇总】', `穿线手工费：¥${formatMoney(order.laborTotal)}`, `护线管费用：¥${formatMoney(order.grommetTotal)}`,
            `球线费用：¥${formatMoney(order.stringTotal)}`, `手胶费用：¥${formatMoney(order.gripTotal)}`,
            `穿线服务兑换券：${order.hasVoucher ? `有，抵扣 ¥${formatMoney(order.voucherDiscount)}` : '没有'}`,
            `总金额：¥${formatMoney(order.totalAmount)}`,
            `付款方式：${order.paymentMethod}`,
        ].join('\n');
        try {
            const resp = await fetch('/api/orders', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ useVoucher: order.hasVoucher, account: localStorage.getItem('fy_account')||'', orderNumber: order.orderNumber, subject: `🏸 穿线预约 ${order.orderNumber} - ${order.name}`, message, rackets: order.rackets.map(r => ({ stringKey: r.stringKey || '' })) }),
            });
            const result = await resp.json();
            if (!result.success) throw new Error(result.message || '发送失败，请稍后再试。');
            // 订单已保存；再由顾客浏览器直发一份邮件给店长（服务器发会被拦，浏览器发不会）
            try { if(!result.duplicate) await fetch('https://api.web3forms.com/submit', { method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, body: JSON.stringify({ access_key: WEB3FORMS_ACCESS_KEY, subject: `🏸 穿线预约 ${order.orderNumber} - ${order.name}`, from_name:'羽毛球穿线预约系统', message }) }); } catch(e) { console.warn('订单邮件发送失败，订单已保存', e); } if(result.consumptionCount) alert('这是你第 '+result.consumptionCount+' 次消费'+(result.voucherEarned?'，恭喜获得一张穿线券！':'，再消费 '+(8-result.consumptionCount%8)+' 次可获得一张穿线券')+'\n当前可用穿线券：'+(result.voucherBalance||0)+' 张');
            closeModal(orderReviewModal); showSuccess(order.orderNumber); pendingOrder = null;
        } catch (error) {
            closeModal(orderReviewModal); showError(error.message || '网络连接失败，请检查网络后重试。');
        } finally {
            confirmSubmitBtn.disabled = false; confirmSubmitBtn.textContent = '确认提交预约'; setLoading(false);
        }
    }

    function validateField(fieldName) {
        const el = document.getElementById(fieldName);
        const errEl = document.querySelector(`.error-msg[data-for="${fieldName}"]`);
        const rule = validators[fieldName];
        const valid = rule.validate(el.value);
        el.classList.toggle('error', !valid);
        errEl.textContent = valid ? '' : rule.message;
        return valid;
    }

    function getSlotStart(date, timeRange) {
        if (!date || !timeRange) return null;
        const [y, m, d] = date.split('-').map(Number);
        const [h, min] = timeRange.split('-')[0].split(':').map(Number);
        const ts = Date.UTC(y, m - 1, d, h, min);
        return Number.isNaN(ts) ? null : ts;
    }

    function getShanghaiNow() {
        const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
        const vals = Object.fromEntries(parts.map(p => [p.type, p.value]));
        return { date: `${vals.year}-${vals.month}-${vals.day}`, timestamp: Date.UTC(Number(vals.year), Number(vals.month) - 1, Number(vals.day), Number(vals.hour), Number(vals.minute)) };
    }

    function updateDropoffTimeOptions() {
        const dde = document.getElementById('dropoffDate');
        const dte = document.getElementById('dropoffTime');
        const ph = dte.options[0];
        const now = getShanghaiNow();
        dde.min = now.date;
        if (dde.value && dde.value < now.date) dde.value = '';
        if (!dde.value) {
            dte.value = ''; dte.disabled = true; ph.textContent = '请选择';
            Array.from(dte.options).slice(1).forEach(o => { o.disabled = true; o.hidden = true; });
            return;
        }
        let avail = 0;
        Array.from(dte.options).slice(1).forEach(o => {
            const ss = getSlotStart(dde.value, o.value);
            const av = ss !== null && ss >= now.timestamp;
            o.disabled = !av; o.hidden = !av; if (av) avail++;
        });
        const sel = dte.selectedOptions[0];
        if (sel && sel.value && sel.disabled) dte.value = '';
        dte.disabled = avail === 0;
        ph.textContent = avail ? '请选择' : '无可选时间';
    }

    function updatePickupTimeOptions() {
        const dde = document.getElementById('dropoffDate');
        const dte = document.getElementById('dropoffTime');
        const pde = document.getElementById('pickupDate');
        const pte = document.getElementById('pickupTime');
        const ph = pte.options[0];
        if (dde.value) {
            pde.min = dde.value;
            if (pde.value && pde.value < dde.value) pde.value = '';
        }
        const dss = getSlotStart(dde.value, dte.value);
        if (!dss || !pde.value) {
            pte.value = ''; pte.disabled = true; ph.textContent = '请选择';
            Array.from(pte.options).slice(1).forEach(o => { o.disabled = true; o.hidden = true; });
            return;
        }
        const minPk = dss + 2 * 60 * 60 * 1000;
        let avail = 0;
        Array.from(pte.options).slice(1).forEach(o => {
            const ps = getSlotStart(pde.value, o.value);
            const av = ps !== null && ps >= minPk;
            o.disabled = !av; o.hidden = !av; if (av) avail++;
        });
        const sel = pte.selectedOptions[0];
        if (sel && sel.value && sel.disabled) pte.value = '';
        pte.disabled = avail === 0;
        ph.textContent = avail ? '请选择' : '无可选时间';
    }

    function validatePickupInterval() {
        const dd = document.getElementById('dropoffDate'), dt = document.getElementById('dropoffTime');
        const pd = document.getElementById('pickupDate'), pt = document.getElementById('pickupTime');
        const ds = getSlotStart(dd.value, dt.value);
        const ps = getSlotStart(pd.value, pt.value);
        if (!ds || !ps) return true;
        if (ps - ds >= 2 * 60 * 60 * 1000) return true;
        const err = document.querySelector('.error-msg[data-for="pickupTime"]');
        err.textContent = '取拍时间必须比送拍时间至少晚 2 小时';
        pt.classList.add('error');
        return false;
    }

    function validateDropoffFuture() {
        const dd = document.getElementById('dropoffDate'), dt = document.getElementById('dropoffTime');
        const ds = getSlotStart(dd.value, dt.value);
        if (!ds || ds >= getShanghaiNow().timestamp) return true;
        const err = document.querySelector('.error-msg[data-for="dropoffTime"]');
        err.textContent = '该送拍时间已经开始或已过去，请重新选择';
        dt.classList.add('error');
        return false;
    }

    function setCardError(card, field, msg) {
        const err = card.querySelector(`[data-error-for="${field}"]`);
        if (err) err.textContent = msg;
    }

    function clearCardError(card, field) {
        setCardError(card, field, '');
        if (field === 'grommet') card.querySelectorAll('input[data-field="grommet"]').forEach(r => r.classList.remove('error'));
    }

    function clearAllErrors() {
        form.querySelectorAll('.error').forEach(el => el.classList.remove('error'));
        form.querySelectorAll('.error-msg, .racket-error').forEach(el => el.textContent = '');
    }

    function getRacketCard(index) {
        if (index === null || index === undefined) return null;
        return racketDetailsContainer.querySelector(`.racket-card[data-index="${index}"]`);
    }

    function generateOrderNumber() {
        const parts = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
        const vals = Object.fromEntries(parts.map(p => [p.type, p.value]));
        return `${vals.year}${vals.month}${vals.day}${Math.floor(1000 + Math.random() * 9000)}`;
    }

    function setLoading(loading) {
        submitBtn.disabled = loading;
        btnText.style.display = loading ? 'none' : 'inline';
        btnLoading.style.display = loading ? 'inline' : 'none';
    }

    function showSuccess(orderNumber) {
        form.style.display = 'none';
        successOrderNumber.textContent = `订单号：${orderNumber}`;
        successMsg.style.display = 'block'; errorMsg.style.display = 'none';
        successMsg.scrollIntoView({ behavior: 'smooth' });
    }

    function showError(message) {
        form.style.display = 'none';
        errorText.textContent = message;
        errorMsg.style.display = 'block'; successMsg.style.display = 'none';
        errorMsg.scrollIntoView({ behavior: 'smooth' });
    }

    function openModal(modal) {
        modal.style.display = 'flex';
        document.body.classList.add('modal-open');
    }

    function closeModal(modal) {
        modal.style.display = 'none';
        if (
            stringModal.style.display === 'none' &&
            gripModal.style.display === 'none' &&
            orderReviewModal.style.display === 'none'
        ) {
            document.body.classList.remove('modal-open');
        }
    }

    function toNumber(value, fallback) {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }

    function indexByKey(list, fallback) {
        const src = Array.isArray(list) && list.length ? list : fallback;
        const out = {};
        src.forEach((item, i) => {
            if (!item || typeof item !== 'object') return;
            const key = String(item.key || ('item' + i)).trim() || ('item' + i);
            out[key] = Object.assign({}, item, { key: key, price: toNumber(item.price, 0), stock: item.stock === null || item.stock === undefined || item.stock === '' ? null : Math.max(0, Math.floor(toNumber(item.stock, 0))), lowStockThreshold: item.lowStockThreshold === null || item.lowStockThreshold === undefined ? 3 : Math.max(0, Math.floor(toNumber(item.lowStockThreshold, 3))) });
        });
        return out;
    }

    function setText(id, value) {
        const el = document.getElementById(id);
        if (el && value !== undefined && value !== null) el.textContent = String(value);
    }

    function renderBrand(value) {
        const el = document.getElementById('brandText');
        if (!el || value === undefined || value === null) return;
        const label = String(value).trim();
        const parts = label.match(/^(.*?)(穿线服务预约)(?:[（(]([^）)]+)[）)])?$/);
        if (!parts || !parts[1]) { el.textContent = label; return; }
        const name = document.createElement('span');
        name.className = 'brand-name';
        name.textContent = parts[1];
        const service = document.createElement('span');
        service.className = 'brand-service';
        service.textContent = parts[2] + (parts[3] ? ' · ' + parts[3] : '');
        el.replaceChildren(name, service);
    }

    function applySiteContent() {
        if (SITE.title) document.title = SITE.title;
        renderBrand(SITE.brand);
        setText('subtitleText', SITE.subtitle);
        setText('phoneText', SITE.phone);
        setText('phoneNoteText', SITE.phoneNote);
        setText('footerText', SITE.footer);

        setText('fraudTitle', NOTICES.fraudTitle);
        setText('fraudText', NOTICES.fraudText);
        setText('safetyTitle', NOTICES.safetyTitle);
        setText('safetyText', NOTICES.safetyText);
        setText('contactNotice', NOTICES.contactNotice);
        setText('addressTitle', NOTICES.addressTitle);
        setText('addressText', NOTICES.address);
        setText('addressNote', (NOTICES.addressNote || '').replace(/\{phone\}/g, SITE.phone || ''));
        setText('stringStockTitle', NOTICES.stringStockTitle);
        setText('stringStockText', NOTICES.stringStockText);
        setText('gripNoticeTitle', NOTICES.gripNoticeTitle);
        setText('gripNoticeText', NOTICES.gripNoticeText);
        setText('paymentNote', NOTICES.paymentNote);

        renderPriceTable();
        renderFeatureList();
        renderTensionTips();
        renderStringOptions();
        renderGripOptions();
        renderTimeSlots();
    }

    function renderPriceTable() {
        const tbody = document.getElementById('priceTableBody');
        if (!tbody) return;
        const rows = ['<tr><td>穿线手工费（每支）</td><td><strong>￥' + formatMoney(LABOR_PRICE) + '</strong></td></tr>'];
        Object.values(GROMMET_OPTIONS).forEach(function (o) {
            if (o.key === 'none') return;
            rows.push('<tr><td>' + escapeHtml(o.name) + '</td><td>+￥' + formatMoney(o.price) + '</td></tr>');
        });
        const gripPrices = Object.values(GRIP_OPTIONS).map(function (o) { return o.price; });
        if (gripPrices.length) {
            const min = Math.min.apply(null, gripPrices);
            const max = Math.max.apply(null, gripPrices);
            rows.push('<tr><td>手胶</td><td>￥' + formatMoney(min) + (min === max ? '' : '–' + formatMoney(max)) + '</td></tr>');
        }
        tbody.innerHTML = rows.join('');

        const notes = document.getElementById('priceNotes');
        if (notes) {
            notes.innerHTML = (NOTICES.priceNotes || []).map(function (n) {
                return '<p class="price-note">' + escapeHtml(n) + '</p>';
            }).join('');
        }
    }

    function renderFeatureList() {
        const ul = document.getElementById('featureList');
        if (!ul) return;
        ul.innerHTML = (SERVICE.features || []).map(function (f) {
            return '<li>' + escapeHtml(f) + '</li>';
        }).join('');
    }

    function renderTensionTips() {
        const ul = document.getElementById('tensionList');
        if (!ul) return;
        ul.innerHTML = (SERVICE.tensionTips || []).map(function (t) {
            return '<li><strong>' + escapeHtml(t.label) + '：</strong>' + escapeHtml(t.range) + '</li>';
        }).join('');
        setText('tensionNote', SERVICE.tensionNote);
    }

    function renderStringOptions() {
        const box = document.getElementById('stringOptions');
        if (!box) return;
        box.innerHTML = Object.values(STRING_OPTIONS).map(function (o) {
            const bits = ['￥' + formatMoney(o.price) + ' / 条'];
            if (o.color) bits.push('颜色：' + o.color);
            if (o.stock === null || o.stock === undefined) bits.push('库存待更新');
            else if (o.stock === 0) bits.push('暂时缺货');
            else if (o.stock <= o.lowStockThreshold) bits.push('仅剩 ' + o.stock + ' 包/套');
            else bits.push('现货 ' + o.stock + ' 包/套');
            if (o.desc) bits.push(o.desc);
            let smalls = '<small>' + escapeHtml(bits.join(' · ')) + '</small>';
            if (o.tip) smalls += '<small class="string-tip">' + escapeHtml(o.tip) + '</small>';
            let stockBadge = ''; let stockClass = ''; const outOfStock = o.stock === 0;
            if (o.stock !== null) {
                if (outOfStock) { stockBadge = '<b class="stock-badge out">暂时缺货</b>'; stockClass = ' out-of-stock'; }
                else if (o.stock <= o.lowStockThreshold) { stockBadge = '<b class="stock-badge low">仅剩 ' + o.stock + ' 包/套</b>'; stockClass = ' low-stock'; }
                else { stockBadge = '<b class="stock-badge in">现货 ' + o.stock + ' 包/套</b>'; stockClass = ' in-stock'; }
            }
            const badges = (o.badges || []).map(function (b, i) { return '<b class="' + (i === 0 ? 'versatile-badge' : 'recommend-badge') + '">' + escapeHtml(b) + '</b>'; }).join('');
            const cls = 'choice-card' + (o.featured ? ' featured-string' : '') + (o.recommended ? ' recommended' : '') + stockClass;
            return '<label class="' + cls + '" aria-disabled="' + outOfStock + '"><input type="radio" name="providedString" value="' + escapeHtml(o.key) + '"' + (outOfStock ? ' disabled' : '') + '><span><strong>' + escapeHtml(o.name) + '</strong>' + smalls + '</span>' + ((badges || stockBadge) ? '<span class="string-badges">' + stockBadge + badges + '</span>' : '') + '</label>';
        }).join('');
    }

    function renderGripOptions() {
        const box = document.getElementById('gripOptions');
        if (!box) return;
        box.innerHTML = Object.values(GRIP_OPTIONS).map(function (o) {
            return '<label class="choice-card">' +
                '<input type="radio" name="providedGrip" value="' + escapeHtml(o.key) + '">' +
                '<span><strong>' + escapeHtml(o.name) + '</strong><small>￥' + formatMoney(o.price) + ' / 条</small></span>' +
                '</label>';
        }).join('');
    }

    function renderTimeSlots() {
        fillTimeSelect(document.getElementById('dropoffTime'), SCHEDULE.dropoffSlots);
        fillTimeSelect(document.getElementById('pickupTime'), SCHEDULE.pickupSlots);
    }

    function fillTimeSelect(select, slots) {
        if (!select) return;
        const list = Array.isArray(slots) ? slots : [];
        select.innerHTML = '<option value="">请选择</option>' + list.map(function (s) {
            return '<option value="' + escapeHtml(s) + '">' + escapeHtml(String(s).replace('-', ' - ')) + '</option>';
        }).join('');
    }

    function grommetRadioOptions(index) {
        return Object.values(GROMMET_OPTIONS).map(function (o) {
            const label = o.key === 'none' ? '不需要' : ((o.short || o.name) + ' +￥' + formatMoney(o.price));
            return '<label class="radio-label"><input type="radio" name="grommet_' + index +
                '" value="' + escapeHtml(o.key) + '" data-field="grommet" required>' + escapeHtml(label) + '</label>';
        }).join('');
    }

    function formatMoney(value) {
        return Number(value).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    }

    function escapeHtml(value) {
        return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
    }

    window.hideError = function () {
        form.style.display = 'block';
        errorMsg.style.display = 'none'; successMsg.style.display = 'none';
        setLoading(false);
    };

    // ============================================
    // 羽毛球粒子背景系统（全平台）
    // ============================================
    (function initBgShuttlecocks() {
        const container = document.getElementById('bgShuttlecocks');
        if (!container) return;

        const icons = ['🏸', '🏸', '🏸', '🏸', '🏸', '🪶', '🪶', '🎯', '🏸', '🏸'];
        var count = ('ontouchstart' in window || navigator.maxTouchPoints > 0) ? 15 : 12;

        for (var i = 0; i < count; i++) {
            var el = document.createElement('span');
            el.className = 'bg-shuttlecock';
            el.textContent = icons[i % icons.length];
            el.style.setProperty('--size', (18 + Math.random() * 40) + 'px');
            el.style.setProperty('--duration', (12 + Math.random() * 16) + 's');
            el.style.setProperty('--delay', (Math.random() * -15) + 's');
            el.style.setProperty('--drift', ((Math.random() - 0.5) * 200) + 'px');
            el.style.setProperty('--spin', (180 + Math.random() * 540) + 'deg');
            el.style.left = (5 + Math.random() * 90) + '%';
            container.appendChild(el);
        }
    })();

    // ============================================
    // 全局点击特效系统（桌面端与触屏端一致）
    // ============================================
    (function initClickEffects() {
        var rippleColors = ['#1a936f', '#2563eb', '#f4a261', '#a855f7', '#f59e0b'];
        var featherIcons = ['🏸', '🪶', '🏸'];
        var starChars = ['✦', '✧', '✨', '💫', '⭐'];

        function addRipple(x, y) {
            var r = document.createElement('div');
            r.className = 'click-ripple';
            var c = rippleColors[Math.floor(Math.random() * rippleColors.length)];
            r.style.left = x + 'px';
            r.style.top = y + 'px';
            r.style.background = 'radial-gradient(circle, ' + c + '66, ' + c + '11, transparent 70%)';
            document.body.appendChild(r);
            setTimeout(function() { if (r.parentNode) r.remove(); }, 1500);
        }

        function addFeathers(x, y) {
            var count = 3;
            for (var i = 0; i < count; i++) {
                var f = document.createElement('span');
                f.className = 'click-feather';
                f.textContent = featherIcons[i % featherIcons.length];
                var angle = (Math.PI * 2 / count) * i;
                var dist = 50 + Math.random() * 70;
                f.style.left = x + 'px';
                f.style.top = y + 'px';
                f.style.setProperty('--dx', (Math.cos(angle) * dist) + 'px');
                f.style.setProperty('--dy', (Math.sin(angle) * dist - 30) + 'px');
                f.style.setProperty('--rot', (Math.random() * 360) + 'deg');
                f.style.fontSize = (20 + Math.random() * 16) + 'px';
                f.style.animationDuration = (0.7 + Math.random() * 0.5) + 's';
                document.body.appendChild(f);
                f.addEventListener('animationend', function() { f.remove(); });
            }
        }

        function addStars(x, y) {
            var count = 5;
            var colors = ['#f4a261', '#ffd700', '#60a5fa', '#a78bfa', '#f472b6'];
            for (var i = 0; i < count; i++) {
                var s = document.createElement('span');
                s.className = 'click-star';
                s.textContent = starChars[i % starChars.length];
                var angle = (Math.PI * 2 / count) * i;
                var dist = 30 + Math.random() * 60;
                s.style.left = x + 'px';
                s.style.top = y + 'px';
                s.style.setProperty('--sx', (Math.cos(angle) * dist) + 'px');
                s.style.setProperty('--sy', (Math.sin(angle) * dist) + 'px');
                s.style.fontSize = (12 + Math.random() * 14) + 'px';
                s.style.color = colors[i % colors.length];
                document.body.appendChild(s);
                s.addEventListener('animationend', function() { s.remove(); });
            }
        }

        var lastFire = 0;
        document.addEventListener('click', function(e) {
            var now = Date.now();
            if (now - lastFire < 150) return;
            lastFire = now;
            addRipple(e.clientX, e.clientY);
            var brandIcons=[
              ['<img src="https://upload.wikimedia.org/wikipedia/commons/a/aa/Logo-Yonex.svg" alt="YONEX">','yonex'],
              ['<img src="https://upload.wikimedia.org/wikipedia/commons/2/29/VICTOR_Badminton_logo.svg" alt="VICTOR">','victor'],
              ['<img src="https://upload.wikimedia.org/wikipedia/commons/3/31/Li-Ning_logo_red.svg" alt="LI-NING">','lining']];
            brandIcons.forEach(function(b,i){
                var el=document.createElement('span');
                el.className='brand-burst '+b[1]; el.innerHTML=b[0];
                var angle=(Math.PI*2/3)*i-Math.PI/2, dist=78+Math.random()*36;
                el.style.left=e.clientX+'px'; el.style.top=e.clientY+'px';
                el.style.setProperty('--dx',(Math.cos(angle)*dist)+'px');
                el.style.setProperty('--dy',(Math.sin(angle)*dist-24)+'px');
                el.style.setProperty('--rot',(Math.random()*36-18)+'deg');
                document.body.appendChild(el);
                setTimeout(function(){el.remove();},1050);
            });
        });
    })();

    // ============================================
    // 鼠标跟随羽毛（仅桌面端）
    // ============================================
    (function initMouseFeather() {
        // 触屏/无鼠标：直接跳过
        if ('ontouchstart' in window || navigator.maxTouchPoints > 0) return;

        var feather = document.createElement('span');
        feather.className = 'mouse-feather';
        feather.textContent = '🏸';
        feather.style.opacity = '0';
        document.body.appendChild(feather);

        var mx = 0, my = 0;
        var cx = 0, cy = 0;

        document.addEventListener('mousemove', function(e) {
            mx = e.clientX;
            my = e.clientY;
            feather.style.opacity = '0.55';
        });

        document.addEventListener('mouseleave', function() {
            feather.style.opacity = '0';
        });

        function tick() {
            cx += (mx - cx) * 0.08;
            cy += (my - cy) * 0.08;
            feather.style.left = (cx - 8) + 'px';
            feather.style.top = (cy - 8) + 'px';
            requestAnimationFrame(tick);
        }
        tick();
    })();

    // ============================================
    // 按钮悬浮羽毛球特效
    // ============================================
    (function initButtonShuttleEffect() {
        function addShuttleHoverEffect(el) {
            el.addEventListener('mouseenter', (e) => {
                const rect = el.getBoundingClientRect();
                const shuttle = document.createElement('span');
                shuttle.className = 'click-feather';
                shuttle.textContent = '🏸';
                shuttle.style.cssText = `
                    position: fixed;
                    left: ${rect.right + 10}px;
                    top: ${rect.top + rect.height / 2}px;
                    pointer-events: none;
                    z-index: 9999;
                    font-size: 28px;
                    --dx: 60px;
                    --dy: -40px;
                    animation: featherFly 1.2s cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
                `;
                document.body.appendChild(shuttle);
                shuttle.addEventListener('animationend', () => shuttle.remove());
            });
        }

        // 给所有按钮和链接添加效果
        document.querySelectorAll('.submit-btn, .primary-btn, .new-order-btn, .retry-btn, .choice-card, .radio-label').forEach(addShuttleHoverEffect);
    })();


    (function initInteractiveMotion() {
        const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const revealTargets = document.querySelectorAll('.info-card, .form-section, .fraud-warning, .booking-qrcode-section');
        if (!reduceMotion && 'IntersectionObserver' in window) {
            const observer = new IntersectionObserver((entries) => { entries.forEach((entry) => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); } }); }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
            revealTargets.forEach((el, i) => { el.classList.add('reveal-on-scroll'); el.style.transitionDelay = Math.min(i * 60, 240) + 'ms'; observer.observe(el); });
        }
        const finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        if (reduceMotion || !finePointer) return;
        document.querySelectorAll('.info-card, .top-price-card').forEach((card) => {
            card.addEventListener('pointermove', (event) => { const rect = card.getBoundingClientRect(); const x = (event.clientX - rect.left) / rect.width - 0.5; const y = (event.clientY - rect.top) / rect.height - 0.5; card.classList.add('tilt-active'); card.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg) translateY(-3px)`; });
            card.addEventListener('pointerleave', () => { card.classList.remove('tilt-active'); card.style.transform = ''; });
        });
    })();

    // ============================================
    // 初始化
    // ============================================
    const today = getShanghaiNow().date;
    document.getElementById('dropoffDate').setAttribute('min', today);
    document.getElementById('pickupDate').setAttribute('min', today);
    updateDropoffTimeOptions();
    updatePickupTimeOptions();
    window.setInterval(() => {
        updateDropoffTimeOptions();
        updatePickupTimeOptions();
    }, 60 * 1000);
})();

// 顾客聊天窗口（暂时下架）
(function(){return;
  const sid=localStorage.getItem('fy_chat_id')||('c'+Date.now()+Math.random().toString(36).slice(2,8));
  localStorage.setItem('fy_chat_id',sid);
  const btn=document.createElement('button');btn.textContent='💬 咨询店长';
  btn.style.cssText='position:fixed;right:16px;bottom:88px;z-index:9999;background:linear-gradient(135deg,#22d3ee,#e879f9);color:#fff;border:0;border-radius:999px;padding:12px 16px;font-size:15px;box-shadow:0 6px 20px rgba(0,0,0,.4)';
  const panel=document.createElement('div');
  panel.style.cssText='display:none;position:fixed;right:12px;bottom:150px;z-index:10002;width:min(340px,92vw);height:min(430px,62vh);background:#141a3d;color:#fff;border:1px solid #7c6cff;border-radius:16px;overflow:hidden;flex-direction:column;box-shadow:0 12px 40px rgba(0,0,0,.5)';
  panel.innerHTML='<div style="padding:12px;background:#1e2560;font-weight:bold">锋羽工作室 · 专属咨询</div><div id="fyChatMsgs" style="flex:1;overflow:auto;padding:12px;font-size:14px"></div><div style="display:flex;gap:8px;padding:10px"><input id="fyChatInput" placeholder="输入消息…" style="flex:1;padding:10px;border-radius:10px;border:0;font-size:16px"><button id="fyChatSend" style="background:#e879f9;color:#fff;border:0;border-radius:10px;padding:10px 14px">发送</button></div>';
  document.body.append(btn,panel);
  const msgs=panel.querySelector('#fyChatMsgs'),input=panel.querySelector('#fyChatInput');
  function render(list){msgs.innerHTML=list.length?list.map(m=>'<div style="margin:8px 0;text-align:'+(m.from==='customer'?'right':'left')+'"><span style="display:inline-block;padding:8px 11px;border-radius:12px;background:'+(m.from==='customer'?'#7c3aed':'#26306e')+'">'+m.text.replace(/</g,'&lt;')+'</span></div>').join(''):'<div style="opacity:.8">你好，有什么想问店长的？穿线、球线、时间都可以问。</div>';msgs.scrollTop=msgs.scrollHeight;}
  async function load(){try{const r=await fetch('/api/chat/messages?sessionId='+encodeURIComponent(sid));render((await r.json()).messages||[]);}catch(e){}}
  btn.onclick=()=>{if(!localStorage.getItem('fy_name')||!/^1\d{10}$/.test(localStorage.getItem('fy_phone')||'')){const n=prompt('请输入你的名字：');if(!n||n.trim().length<2)return;const ph=prompt('请输入你的电话：');if(!/^1\d{10}$/.test((ph||'').replace(/\D/g,''))){alert('电话格式不对');return;}localStorage.setItem('fy_name',n.trim());localStorage.setItem('fy_phone',ph.replace(/\D/g,''));}panel.style.display=panel.style.display==='none'?'flex':'none';load();};
  panel.querySelector('#fyChatSend').onclick=async()=>{const text=input.value.trim();if(!text)return;input.value='';const name=localStorage.getItem('fy_name')||document.getElementById('name')?.value||'顾客';const r=await fetch('/api/chat/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId:sid,name,phone:localStorage.getItem('fy_phone')||'',account:localStorage.getItem('fy_account')||'',text})});render((await r.json()).messages||[]);};
  setInterval(()=>{if(panel.style.display!=='none'&&document.activeElement!==input)load();},4000);
})();

// 顾客登录查看订单与聊天
(function(){
 const btn=document.createElement('button');btn.textContent='👤 我的订单';
 btn.style.cssText='position:fixed;right:16px;bottom:140px;z-index:9999;background:#26306e;color:#fff;border:1px solid #7c6cff;border-radius:999px;padding:11px 15px;font-size:15px';
 const panel=document.createElement('div');
 panel.style.cssText='display:none;position:fixed;inset:8% 4%;z-index:10000;background:#141a3d;color:#fff;border:1px solid #7c6cff;border-radius:16px;padding:16px;overflow:auto';
 panel.innerHTML='<h3>顾客账号</h3><p>先注册账号，再登录查看历史订单。</p><input id="fyLoginUser" placeholder="电话（登录账号）" style="width:100%;padding:11px;margin:6px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><input id="fyLoginPass" type="password" placeholder="密码（至少6位）" style="width:100%;padding:11px;margin:6px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><input id="fyLoginName" placeholder="姓名" style="width:100%;padding:11px;margin:6px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><input id="fyLoginPhone" placeholder="手机号" inputmode="numeric" style="width:100%;padding:11px;margin:6px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><button id="fyLoginBtn" style="background:#e879f9;color:#fff;border:0;border-radius:10px;padding:11px 18px">登录</button> <button id="fyRegisterBtn" style="background:#22d3ee;color:#fff;border:0;border-radius:10px;padding:11px 18px">注册账号</button> <button id="fyMyForgot" style="background:none;color:#7dd3fc;border:0;padding:11px 6px">忘记密码</button> <button id="fyLoginClose" style="background:#333;color:#fff;border:0;border-radius:10px;padding:11px 18px">关闭</button><div id="fyLoginResult" style="white-space:pre-wrap;margin-top:14px;font-size:14px;line-height:1.6"></div>';
 document.body.append(btn,panel);
 btn.onclick=()=>{panel.style.display='block';/* fy_auto_login */ const saved=localStorage.getItem('fy_account'); if(saved){panel.querySelector('#fyLoginUser').style.display='none';panel.querySelector('#fyLoginPhone').value=saved;panel.querySelector('#fyLoginPhone').style.display=''; panel.querySelector('#fyLoginResult').textContent='已保存登录信息：'+saved+'，可直接查看订单，或重新登录刷新记录。';}/* fy_new_device */ const isNew=!localStorage.getItem('fy_account'); panel.querySelector('#fyRegisterBtn').style.display=isNew?'':'none'; panel.querySelector('#fyLoginName').style.display=isNew?'':'none'; panel.querySelector('#fyLoginPhone').style.display='';panel.querySelector('#fyLoginUser').style.display='none'; panel.querySelector('p').textContent=isNew?'新顾客请先注册（名字、电话、密码），注册后即可查订单。':'欢迎回来，输入电话和密码登录即可。'; panel.querySelector('#fyLoginName').value=document.getElementById('name')?.value||'';panel.querySelector('#fyLoginPhone').value=document.getElementById('contact')?.value||'';};
 panel.querySelector('#fyLoginClose').onclick=()=>panel.style.display='none';
 panel.querySelector('#fyLoginBtn').onclick=async()=>{
  const username=panel.querySelector('#fyLoginPhone').value.trim(),password=panel.querySelector('#fyLoginPass').value;
  const r=await fetch('/api/customer/account-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password})});
  const d=await r.json();const box=panel.querySelector('#fyLoginResult');
  if(!r.ok){box.textContent=d.error||'登录失败';return;}localStorage.setItem('fy_account',d.username);localStorage.setItem('fy_phone',d.phone);localStorage.setItem('fy_token',d.token||'');localStorage.removeItem('fy_pass');localStorage.setItem('fy_name',d.name);
  box.textContent='你好，'+d.name+'\n\n【历史订单 '+d.orders.length+' 条】\n'+(d.orders.map(o=>o.message).join('\n---\n')||'暂无订单');
 };
 panel.querySelector('#fyRegisterBtn').onclick=async()=>{const password=panel.querySelector('#fyLoginPass').value,name=panel.querySelector('#fyLoginName').value.trim(),phone=panel.querySelector('#fyLoginPhone').value.trim(),username=phone;const r=await fetch('/api/customer/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password,name,phone})});const d=await r.json();panel.querySelector('#fyLoginResult').textContent=r.ok?'注册成功，请点登录。':(d.error||'注册失败');};
})();


// fy_check_deleted 后台删除后需重新注册
(async()=>{const u=localStorage.getItem('fy_account');if(!u)return;try{const d=await(await fetch('/api/customer/exists?username='+encodeURIComponent(u))).json();if(!d.exists){['fy_account','fy_token','fy_name','fy_phone','fy_chat_id'].forEach(k=>localStorage.removeItem(k));alert('你的顾客信息已被店长删除，请重新注册。');}}catch(e){}})();

// 顾客注册门禁
(function(){
 if(localStorage.getItem('fy_account'))return;
 const ov=document.createElement('div');
 ov.style.cssText='position:fixed;inset:0;z-index:20000;background:rgba(5,8,30,.96);color:#fff;display:flex;align-items:center;justify-content:center;padding:20px';
 ov.innerHTML='<div style="width:min(380px,92vw);background:#141a3d;border:1px solid #7c6cff;border-radius:18px;padding:22px"><h3>欢迎来到锋羽工作室</h3><p>请先注册或登录后进入网站。请保存好你的姓名、电话和密码，下次登录要用。</p><input id="fyGateName" placeholder="姓名" style="width:100%;padding:12px;margin:7px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><input id="fyGatePhone" placeholder="电话" inputmode="numeric" style="width:100%;padding:12px;margin:7px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><input id="fyGatePass" type="password" placeholder="密码（至少6位）" style="width:100%;padding:12px;margin:7px 0;border-radius:10px;border:0;font-size:16px;box-sizing:border-box"><button id="fyGateRegister" style="background:#22d3ee;color:#fff;border:0;border-radius:10px;padding:12px 18px;margin-right:8px">注册进入</button><button id="fyGateLogin" style="background:#e879f9;color:#fff;border:0;border-radius:10px;padding:12px 18px">登录进入</button> <button id="fyForgot" style="background:none;color:#7dd3fc;border:0;padding:12px 6px">忘记密码</button><div id="fyGateMsg" style="margin-top:12px;color:#fda4af"></div></div>';
 document.body.appendChild(ov);
 async function go(register){
  const name=ov.querySelector('#fyGateName').value.trim(),phone=ov.querySelector('#fyGatePhone').value.trim(),password=ov.querySelector('#fyGatePass').value;
  const url=register?'/api/customer/register':'/api/customer/account-login';
  const body=register?{name,phone,password}:{username:phone,password};
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();
  if(!r.ok){ov.querySelector('#fyGateMsg').textContent=d.error||'失败，请重试';return;}
  localStorage.setItem('fy_account',phone);localStorage.setItem('fy_name',register?name:d.name);localStorage.setItem('fy_phone',phone);
  alert('请保存好你的姓名、电话和密码，下次登录要用。');ov.remove();
 }
 ov.querySelector('#fyGateRegister').onclick=()=>go(true);
 ov.querySelector('#fyGateLogin').onclick=()=>go(false); ov.querySelector('#fyForgot').onclick=async()=>{const name=ov.querySelector('#fyGateName').value.trim(),phone=ov.querySelector('#fyGatePhone').value.trim();if(!name||!/^1\d{10}$/.test(phone.replace(/\D/g,''))){ov.querySelector('#fyGateMsg').textContent='先填姓名和电话，再点忘记密码';return;}const pw=prompt('设置新密码（至少6位）：');if(!pw)return;const r=await fetch('/api/customer/forgot-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,phone,password:pw})});const d=await r.json();ov.querySelector('#fyGateMsg').textContent=r.ok?'重置申请已提交，请微信联系店长核对本人，店长批准后新密码生效。':(d.error||'提交失败');};
})();

// fy_autofill 自动填姓名手机号
(function(){const n=localStorage.getItem('fy_name'),ph=localStorage.getItem('fy_phone');const ne=document.getElementById('name'),ce=document.getElementById('contact');if(ne&&n&&!ne.value)ne.value=n;if(ce&&ph&&!ce.value)ce.value=ph;})();



// 悬浮窗拖动
(function(){
 function makeDrag(el,key){
  if(!el||el.dataset.drag)return; el.dataset.drag=1;
  const saved=localStorage.getItem(key); if(saved){try{const p=JSON.parse(saved);el.style.left=p.x+'px';el.style.top=p.y+'px';el.style.right='auto';el.style.bottom='auto';}catch(e){}}
  let sx,sy,ox,oy,moved=false;
  el.addEventListener('touchstart',e=>{const t=e.touches[0];sx=t.clientX;sy=t.clientY;const r=el.getBoundingClientRect();ox=r.left;oy=r.top;moved=false;},{passive:true});
  el.addEventListener('touchmove',e=>{const t=e.touches[0];const dx=t.clientX-sx,dy=t.clientY-sy;if(Math.abs(dx)+Math.abs(dy)>6)moved=true;if(moved){el.style.left=Math.max(0,Math.min(innerWidth-el.offsetWidth,ox+dx))+'px';el.style.top=Math.max(0,Math.min(innerHeight-el.offsetHeight,oy+dy))+'px';el.style.right='auto';el.style.bottom='auto';e.preventDefault();}},{passive:false});
  el.addEventListener('touchend',()=>{if(moved){localStorage.setItem(key,JSON.stringify({x:el.offsetLeft,y:el.offsetTop}));setTimeout(()=>moved=false,50);}},true);
  el.addEventListener('click',e=>{if(moved){e.stopImmediatePropagation();e.preventDefault();}},true);
 }
 setInterval(()=>{document.querySelectorAll('button').forEach(b=>{if(b.textContent.includes('咨询店长'))makeDrag(b,'fy_drag_chat');if(b.textContent.includes('我的订单'))makeDrag(b,'fy_drag_orders');});},500);
})();

// 窗口内返回键
(function(){
 setInterval(()=>{
  document.querySelectorAll('div').forEach(d=>{
   if(d.dataset.fyBack||!d.style||d.style.position!=='fixed')return;
   if(getComputedStyle(d).display==='none')return;
   if(!d.querySelector('input,button'))return;
   d.dataset.fyBack=1;
   const b=document.createElement('button');b.textContent='← 返回';
   b.style.cssText='position:absolute;top:10px;right:10px;z-index:5;background:#26306e;color:#fff;border:1px solid #7c6cff;border-radius:999px;padding:7px 12px;font-size:14px';
   b.onclick=()=>{d.style.display='none';};
   if(getComputedStyle(d).position==='static')d.style.position='relative';
   d.appendChild(b);
  });
 },600);
})();

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(navigator.vibrate)navigator.vibrate(35);b.style.transform='scale(.93)';b.style.filter='brightness(1.5)';setTimeout(()=>{b.style.transform='';b.style.filter='';},160);if(b.id==='fyMyForgot'){const panel=b.closest('div');const name=panel.querySelector('#fyLoginName')?.value.trim(),phone=panel.querySelector('#fyLoginPhone')?.value.trim();if(!name||!/^1\d{10}$/.test((phone||'').replace(/\D/g,''))){alert('先填姓名和电话，再点忘记密码');return;}const pw=prompt('设置新密码（至少6位）：');if(!pw)return;fetch('/api/customer/forgot-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,phone,password:pw})}).then(r=>r.json().then(d=>alert(r.ok?'重置申请已提交，请微信联系店长核对本人，店长批准后新密码生效。':(d.error||'提交失败'))));}});
