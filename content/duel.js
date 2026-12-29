window.__DUEL__ = {
  "sectors": [
    {
      "id": "social",
      "emoji": "💬"
    },
    {
      "id": "money",
      "emoji": "💰"
    },
    {
      "id": "device",
      "emoji": "📱"
    }
  ],
  "cards": [
    {
      "id": "soc_private",
      "sector": "social",
      "name": "Приватный профиль",
      "emoji": "👤",
      "cost": 1,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "none"
      },
      "text": "Профиль закрыт: мошенники не видят личное."
    },
    {
      "id": "soc_links",
      "sector": "social",
      "name": "Проверка ссылок",
      "emoji": "🔗",
      "cost": 2,
      "power": 3,
      "type": "defense",
      "ability": {
        "kind": "weakenStrongestEnemy",
        "amount": 2
      },
      "text": "Отсекает фишинговую ссылку: −2 сильнейшей карте врага в секторе."
    },
    {
      "id": "soc_report",
      "sector": "social",
      "name": "Жалоба на фейк",
      "emoji": "🚩",
      "cost": 1,
      "power": 1,
      "type": "defense",
      "ability": {
        "kind": "nextEnemyMinus1",
        "amount": 1
      },
      "text": "Следующая карта врага в секторе входит с −1."
    },
    {
      "id": "soc_shot",
      "sector": "social",
      "name": "Скриншот переписки",
      "emoji": "📸",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "reviveLastDestroyed",
        "amount": 1
      },
      "text": "Доказательства сохранены: возвращает последнюю уничтоженную карту с +1."
    },
    {
      "id": "soc_block",
      "sector": "social",
      "name": "Чёрный список",
      "emoji": "⛔",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "blockFirstEnemy"
      },
      "text": "Первая карта врага в секторе не сработает (останется гипотезой)."
    },
    {
      "id": "soc_filter",
      "sector": "social",
      "name": "Фильтр слухов",
      "emoji": "🧠",
      "cost": 3,
      "power": 3,
      "type": "defense",
      "ability": {
        "kind": "buffAlliesSector",
        "amount": 1
      },
      "text": "+1 всем твоим картам в секторе, пока карта — теория."
    },
    {
      "id": "soc_phish",
      "sector": "social",
      "name": "Фишинг-рассылка",
      "emoji": "🎣",
      "cost": 2,
      "power": 3,
      "type": "attack",
      "ability": {
        "kind": "weakenStrongestEnemy",
        "amount": 2
      },
      "text": "Атака: −2 сильнейшей карте врага в секторе."
    },
    {
      "id": "soc_dox",
      "sector": "social",
      "name": "Доксинг",
      "emoji": "⚠️",
      "cost": 1,
      "power": 2,
      "type": "attack",
      "ability": {
        "kind": "nextEnemyMinus1",
        "amount": 1
      },
      "text": "Следующая карта врага в секторе входит с −1."
    },
    {
      "id": "money_2fa",
      "sector": "money",
      "name": "Двухфакторка (2FA)",
      "emoji": "🔐",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "blockFirstEnemy"
      },
      "text": "Пока на поле: первая карта врага в секторе не активирует способность."
    },
    {
      "id": "money_pm",
      "sector": "money",
      "name": "Менеджер паролей",
      "emoji": "🗝️",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "buffAlliesSector",
        "amount": 1
      },
      "text": "+1 всем твоим картам в секторе, пока карта — теория."
    },
    {
      "id": "money_phish",
      "sector": "money",
      "name": "Фишинг",
      "emoji": "🎣",
      "cost": 2,
      "power": 3,
      "type": "attack",
      "ability": {
        "kind": "weakenStrongestEnemy",
        "amount": 2
      },
      "text": "Атака: −2 сильнейшей карте врага в секторе."
    },
    {
      "id": "money_vish",
      "sector": "money",
      "name": "Вишинг (звонок)",
      "emoji": "📞",
      "cost": 1,
      "power": 2,
      "type": "attack",
      "ability": {
        "kind": "nextEnemyMinus1",
        "amount": 1
      },
      "text": "Следующая карта врага в секторе входит с −1."
    },
    {
      "id": "money_backup",
      "sector": "money",
      "name": "Резервная копия",
      "emoji": "💾",
      "cost": 3,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "reviveLastDestroyed",
        "amount": 1
      },
      "text": "Возвращает последнюю уничтоженную карту с +1 силы."
    },
    {
      "id": "money_vcard",
      "sector": "money",
      "name": "Виртуальная карта",
      "emoji": "💳",
      "cost": 2,
      "power": 3,
      "type": "defense",
      "ability": {
        "kind": "none"
      },
      "text": "Отдельная карта под онлайн-покупки: утечка не страшна."
    },
    {
      "id": "money_freeze",
      "sector": "money",
      "name": "Заморозка счёта",
      "emoji": "❄️",
      "cost": 3,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "none"
      },
      "text": "Счёт заморожен — переводы мошенникам невозможны."
    },
    {
      "id": "money_tax",
      "sector": "money",
      "name": "«Штраф от ФНС»",
      "emoji": "💸",
      "cost": 1,
      "power": 1,
      "type": "attack",
      "ability": {
        "kind": "none"
      },
      "text": "Мошенническая «письма счастья»: слабая атака."
    },
    {
      "id": "dev_wifi",
      "sector": "device",
      "name": "Публичный Wi-Fi",
      "emoji": "📶",
      "cost": 3,
      "power": 3,
      "type": "defense",
      "ability": {
        "kind": "rampPerRound"
      },
      "text": "+1 сила за каждый раунд на поле. Уничтожается, если ты ошибся в этом секторе."
    },
    {
      "id": "dev_av",
      "sector": "device",
      "name": "Антивирус",
      "emoji": "🛡️",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "buffAlliesSector",
        "amount": 1
      },
      "text": "+1 всем твоим картам в секторе, пока карта — теория."
    },
    {
      "id": "dev_upd",
      "sector": "device",
      "name": "Автообновления",
      "emoji": "🔄",
      "cost": 2,
      "power": 3,
      "type": "defense",
      "ability": {
        "kind": "none"
      },
      "text": "Патчи закрывают дыры до того, как их найдут."
    },
    {
      "id": "dev_remote",
      "sector": "device",
      "name": "Отключить удалённый доступ",
      "emoji": "🚫",
      "cost": 1,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "nextEnemyMinus1",
        "amount": 1
      },
      "text": "Следующая карта врага в секторе входит с −1."
    },
    {
      "id": "dev_vpn",
      "sector": "device",
      "name": "VPN",
      "emoji": "🕶️",
      "cost": 2,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "blockFirstEnemy"
      },
      "text": "Трафик зашифрован: первая карта врага в секторе не сработает."
    },
    {
      "id": "dev_lock",
      "sector": "device",
      "name": "Блокировка экрана",
      "emoji": "🔒",
      "cost": 1,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "none"
      },
      "text": "Пин-код спасает, когда телефон остался без присмотра."
    },
    {
      "id": "dev_cloud",
      "sector": "device",
      "name": "Облачный бэкап",
      "emoji": "☁️",
      "cost": 3,
      "power": 2,
      "type": "defense",
      "ability": {
        "kind": "reviveLastDestroyed",
        "amount": 1
      },
      "text": "Вернёт последнюю уничтоженную карту с +1."
    },
    {
      "id": "dev_scam",
      "sector": "device",
      "name": "Фейковая техподдержка",
      "emoji": "🎧",
      "cost": 2,
      "power": 3,
      "type": "attack",
      "ability": {
        "kind": "drainStrongestEnemy",
        "amount": 1
      },
      "text": "Крадёт 1 силу у сильнейшей твоей карты в секторе."
    }
  ],
  "bots": [
    {
      "id": "bot_visher",
      "name": "Доверчивый голос",
      "emoji": "📞",
      "rule": "spamCheap",
      "blurb": "Звонит и спамит дешёвыми картами, пока хватает энергии.",
      "deck": [
        "money_vish",
        "soc_dox",
        "soc_report",
        "dev_remote",
        "money_tax",
        "soc_private",
        "dev_lock",
        "soc_links",
        "money_vish",
        "dev_remote",
        "soc_dox",
        "money_tax"
      ]
    },
    {
      "id": "bot_fisher",
      "name": "Ловкий фишер",
      "emoji": "🎣",
      "rule": "buffAttacks",
      "blurb": "Каждая его атакующая карта входит с +1 силы.",
      "deck": [
        "soc_phish",
        "money_phish",
        "dev_scam",
        "money_vish",
        "soc_dox",
        "money_vcard",
        "dev_upd",
        "soc_links",
        "money_2fa",
        "dev_av",
        "soc_filter",
        "money_backup"
      ]
    },
    {
      "id": "bot_bank",
      "name": "Техподдержка из банка",
      "emoji": "🏦",
      "rule": "stealStrongest",
      "blurb": "Крадёт силу твоих карт: сильнейшая карта в секторе теряет 1.",
      "deck": [
        "dev_scam",
        "dev_remote",
        "money_vish",
        "dev_scam",
        "money_tax",
        "dev_lock",
        "soc_dox",
        "money_vcard",
        "dev_upd",
        "soc_phish",
        "money_vish",
        "dev_remote"
      ]
    }
  ],
  "difficulties": [
    {
      "id": "easy",
      "level": 1,
      "name": "Новичок",
      "botId": "bot_visher",
      "botSkill": 0.8,
      "questionMix": {
        "easy": 0.6,
        "medium": 0.3,
        "hard": 0.1
      },
      "reward": {
        "xp": 15,
        "coins": 10
      }
    },
    {
      "id": "medium",
      "level": 2,
      "name": "Охотник",
      "botId": "bot_fisher",
      "botSkill": 1,
      "questionMix": {
        "easy": 0.3,
        "medium": 0.5,
        "hard": 0.2
      },
      "reward": {
        "xp": 25,
        "coins": 18
      }
    },
    {
      "id": "hard",
      "level": 3,
      "name": "Мастер обмана",
      "botId": "bot_bank",
      "botSkill": 1.2,
      "questionMix": {
        "easy": 0.1,
        "medium": 0.4,
        "hard": 0.5
      },
      "reward": {
        "xp": 40,
        "coins": 30
      }
    }
  ],
  "questions": [
    {
      "id": "dq_ev_sms_package",
      "source": "ev_sms_package",
      "sector": "money",
      "diff": "medium",
      "q": "SMS: «Ваша посылка задержана, перейдите по ссылке для оплаты». Что делать?",
      "a": [
        "Открыть ссылку — посылка дорогая",
        "Игнорировать и проверить в официальном приложении",
        "Переслать другу, пусть посмотрит"
      ],
      "ok": 1,
      "tip": "Это фишинг! Ссылки из SMS о посылках — классическая ловушка мошенников.",
      "xp": 5
    },
    {
      "id": "dq_ev_mama_new_number",
      "source": "ev_mama_new_number",
      "sector": "social",
      "diff": "medium",
      "q": "Незнакомец: «Мама, это ты? У меня новый номер, скинь деньги срочно»",
      "a": [
        "Сразу перевести — вдруг правда мама",
        "Позвонить маме на обычный номер и проверить",
        "Написать «ок» и ждать"
      ],
      "ok": 1,
      "tip": "Взлом аккаунтов близких — частый сценарий. Проверяй по другому каналу.",
      "xp": 5
    },
    {
      "id": "dq_ev_free_course_card",
      "source": "ev_free_course_card",
      "sector": "money",
      "diff": "easy",
      "q": "Сайт даёт «бесплатный» курс, но просит данные карты «для верификации»",
      "a": [
        "Ввести карту — курс же бесплатный",
        "Закрыть сайт: честные сервисы так не делают",
        "Ввести, но пустую карту"
      ],
      "ok": 1,
      "tip": "Запрос карты за «бесплатное» — сигнал мошенничества.",
      "xp": 5
    },
    {
      "id": "dq_ev_sms_code_friend",
      "source": "ev_sms_code_friend",
      "sector": "money",
      "diff": "hard",
      "q": "Друг просит твой код из SMS «для верификации его аккаунта»",
      "a": [
        "Отправить — друг же",
        "Отказать: код открывает ТВОЙ аккаунт",
        "Отправить половину кода"
      ],
      "ok": 1,
      "tip": "Коды из SMS — ключ от твоих аккаунтов. Их нельзя никому отправлять.",
      "xp": 5
    },
    {
      "id": "dq_ev_public_wifi",
      "source": "ev_public_wifi",
      "sector": "device",
      "diff": "easy",
      "q": "Публичный Wi-Fi в кафе просит войти через соцсеть",
      "a": [
        "Войти — так быстрее",
        "Использовать мобильный интернет или VPN",
        "Ввести логин и пароль дважды"
      ],
      "ok": 1,
      "tip": "Публичный Wi-Fi может перехватывать данные. Лучше VPN или мобильный интернет.",
      "xp": 5
    },
    {
      "id": "dq_ev_procrastination",
      "source": "ev_procrastination",
      "sector": "device",
      "diff": "easy",
      "q": "Хомяк планировал учиться, но уже час скроллит ленту. Что выбрать?",
      "a": [
        "Ещё 5 минуточек и начать",
        "Таймер на 15 минут, телефон — в другую комнату",
        "Отложить на завтра"
      ],
      "ok": 1,
      "tip": "Правило 15 минут: маленький кусочек задачи — самый простой способ победить прокрастинацию.",
      "xp": 5
    },
    {
      "id": "dq_ev_late_sleep",
      "source": "ev_late_sleep",
      "sector": "device",
      "diff": "easy",
      "q": "Хомяк лёг в 2 часа ночи: «сериальчик важнее сна». Итог дня?",
      "a": [
        "Такой отдых важнее сна",
        "Сон — приоритет: на свежую голову эффективнее",
        "Допить сериал и поесть"
      ],
      "ok": 1,
      "tip": "Сон — фундамент памяти и концентрации. Привычка «до 23:00» работает лучше мотивации.",
      "xp": 5
    },
    {
      "id": "dq_ev_harsh_feedback",
      "source": "ev_harsh_feedback",
      "sector": "social",
      "diff": "medium",
      "q": "Одногруппник резко раскритиковал идею хомяка. Как отреагировать?",
      "a": [
        "Ответить резко — он первый начал",
        "«Спасибо, что именно стоит улучшить?» — спокойно уточнить",
        "Молча обидеться"
      ],
      "ok": 1,
      "tip": "Конструктивный вопрос превращает конфликт в обратную связь — ключевой софт-скилл.",
      "xp": 5
    },
    {
      "id": "dq_ev_catastrophizing",
      "source": "ev_catastrophizing",
      "sector": "social",
      "diff": "hard",
      "q": "Хомяк провалил тест и думает: «я тупой, никогда не получится». Это...",
      "a": [
        "Правда, надо смириться",
        "Искажение мышления: один тест ≠ способности",
        "Повод забросить учёбу"
      ],
      "ok": 1,
      "tip": "Это «ярлыки» — когнитивное искажение. Отделяй факт («не сдал») от вывода о себе.",
      "xp": 5
    },
    {
      "id": "dq_ev_exam_anxiety",
      "source": "ev_exam_anxiety",
      "sector": "device",
      "diff": "medium",
      "q": "Перед экзаменом у хомяка трясутся лапки. Лучшая первая помощь?",
      "a": [
        "Гнать себя учиться без сна",
        "Дыхание 4-4-6 и короткий отдых",
        "Три кофе подряд"
      ],
      "ok": 1,
      "tip": "Медленный выдох активирует парасимпатическую систему — телу становится безопасно.",
      "xp": 5
    },
    {
      "id": "dq_ev_sad_days",
      "source": "ev_sad_days",
      "sector": "social",
      "diff": "easy",
      "q": "Хомяк третий день грустит без причины. Что правильно?",
      "a": [
        "«Соберись, всё в твоих лапках»",
        "Не винить себя; рассказать близкому, при затянувшемся — к психологу",
        "Запереться и ждать"
      ],
      "ok": 1,
      "tip": "Затянувшееся подавленное настроение — сигнал обратиться за поддержкой. Это нормально.",
      "xp": 5
    },
    {
      "id": "dq_ev_friend_hacked",
      "source": "ev_friend_hacked",
      "sector": "social",
      "diff": "medium",
      "q": "В соцсети пишет «друг», хотя его страницу недавно взломали: «Срочно! Нужны деньги на операцию, переведи на эту карту!» Что делать?",
      "a": [
        "Быстро перевести — другу может быть плохо",
        "Позвонить другу на старый номер и спросить, писал ли он это",
        "Перевести немного, 500 ₽, чтобы помочь"
      ],
      "ok": 1,
      "tip": "Взломанный аккаунт — классика мошенничества. Никаких переводов, пока не проверишь голосом или в другом мессенджере.",
      "xp": 5
    },
    {
      "id": "dq_ev_fake_profile",
      "source": "ev_fake_profile",
      "sector": "social",
      "diff": "easy",
      "q": "Знакомый запустил страницу «инвестиций»: «Гарантирую 200% дохода за неделю! Переведи 5 000 ₽ — и начнём».",
      "a": [
        "Вложить 5 000 ₽ — знакомый же не обманет",
        "Пожаловаться на профиль и предупредить знакомого лично",
        "Спросить «а где договор?» — и всё равно вложить"
      ],
      "ok": 1,
      "tip": "Гарантированная сверхдоходность — главный признак финансовой пирамиды. Аккаунт «знакомого» могли взломать.",
      "xp": 5
    },
    {
      "id": "dq_ev_new_number_msg",
      "source": "ev_new_number_msg",
      "sector": "social",
      "diff": "medium",
      "q": "В мессенджере сообщение: «Это я, у меня новый номер! Старый заблокировали. Срочно кинь 2 000 ₽ на этот счёт».",
      "a": [
        "Перевести деньги на новый «счёт»",
        "Написать «ок», но денег не переводить",
        "Позвонить по старому номеру или спросить в другом чате"
      ],
      "ok": 2,
      "tip": "Новый номер + срочность + просьба денег = классическая схема. Проверяй через другой канал связи.",
      "xp": 5
    },
    {
      "id": "dq_ev_bank_sms_code",
      "source": "ev_bank_sms_code",
      "sector": "money",
      "diff": "hard",
      "q": "Звонит «сотрудник банка»: «Ваша карта заблокирована! Назовите код из SMS, чтобы её разблокировать».",
      "a": [
        "Продиктовать код — это же банк",
        "Положить трубку и перезвонить по номеру на обороте карты",
        "Сказать только первую половину кода"
      ],
      "ok": 1,
      "tip": "Банк никогда не просит код из SMS по телефону. Это попытка украсть деньги — звони сам по официальному номеру.",
      "xp": 5
    },
    {
      "id": "dq_ev_remote_access",
      "source": "ev_remote_access",
      "sector": "device",
      "diff": "hard",
      "q": "«Техподдержка» звонит сама и просит установить программу, «чтобы помочь с компьютером удалённо».",
      "a": [
        "Установить — они же помогают",
        "Отказаться: настоящая поддержка сама не звонит",
        "Установить, но сначала отключить интернет"
      ],
      "ok": 1,
      "tip": "Удалённый доступ = полный контроль над твоим компьютером. Ничего не устанавливай по входящему звонку.",
      "xp": 5
    },
    {
      "id": "dq_ev_game_password",
      "source": "ev_game_password",
      "sector": "device",
      "diff": "medium",
      "q": "Друг в игре просит: «Дай пароль от аккаунта, я зайду и помогу пройти уровень».",
      "a": [
        "Дать пароль — это же друг",
        "Отказать: пароль никому не дают",
        "Дать, а потом сменить"
      ],
      "ok": 1,
      "tip": "Пароль — только твой. Через чужой вход могут украсть аккаунт вместе с привязанной картой.",
      "xp": 5
    },
    {
      "id": "dq_ev_geolocation",
      "source": "ev_geolocation",
      "sector": "social",
      "diff": "medium",
      "q": "Новый знакомый из чата просит включить геолокацию: «Чтобы я понял, где мы встретимся».",
      "a": [
        "Включить — он же почти знакомый",
        "Не включать геолокацию незнакомым людям",
        "Включить на 5 минут"
      ],
      "ok": 1,
      "tip": "Геолокация незнакомцу — это риск. Делись локацией только с близкими и встречайся в людных местах.",
      "xp": 5
    }
  ]
};
