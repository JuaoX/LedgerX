export function Logo() {
  return (
    <a className="logo" href="#inicio" aria-label="LedgerX, início">
      <img src={import.meta.env.BASE_URL + 'ledgerx.png'} alt="LedgerX" />
    </a>
  )
}

export function Wallet() {
  return (
    <svg
      viewBox="0 0 620 490"
      className="wallet"
      aria-hidden="true"
      fill="none"
      stroke="#101013"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <path id="spark" d="M0-42 Q4-6 37 0 Q4 6 0 42 Q-5 6-37 0 Q-5-6 0-42Z" />
        <g id="coin">
          <ellipse cx="6" cy="5" rx="39" ry="44" fill="#111" />
          <ellipse rx="39" ry="44" fill="#ffcb21" />
          <ellipse rx="31" ry="36" strokeWidth="1.5" />
          <path d="M12-12C9-22-13-22-13-10S13-4 13 9-10 22-14 12M0-25V25" strokeWidth="5" />
        </g>
        <g id="bill">
          <rect width="115" height="184" rx="4" fill="white" />
          <path d="M12 32Q32 32 32 12H83Q83 32 103 32V152Q83 152 83 172H32Q32 152 12 152Z" fill="#fff" />
          <circle cx="57" cy="90" r="31" fill="#ffcb21" />
          <circle cx="57" cy="39" r="6" fill="#111" />
          <path d="M65 81C62 73 46 74 47 83S68 85 68 96 50 107 46 99 M57 71V109" strokeWidth="4" />
        </g>
      </defs>
      <g strokeWidth="1.35" transform="rotate(-24 306 258)">
        <ellipse cx="306" cy="258" rx="315" ry="80" />
        <ellipse cx="306" cy="258" rx="315" ry="113" />
        <ellipse cx="306" cy="258" rx="315" ry="146" />
      </g>
      <g fill="#101013" stroke="none">
        <use href="#spark" transform="translate(128 102) rotate(-12) scale(1.14)" />
        <use href="#spark" transform="translate(504 351) rotate(14) scale(.94)" />
        <use href="#spark" transform="translate(203 428) scale(.51)" />
        <circle cx="64" cy="236" r="12" />
        <circle cx="556" cy="194" r="8" />
        <circle cx="403" cy="56" r="5" />
      </g>
      <g fill="#ffca19" stroke="none">
        <circle cx="168" cy="183" r="14" />
        <circle cx="466" cy="397" r="12" />
        <circle cx="573" cy="264" r="17" />
        <use href="#spark" transform="translate(228 42) scale(.42)" />
      </g>
      <g className="float">
        <g transform="rotate(-12 311 289)">
          <path d="M166 221Q166 199 190 192L390 153Q417 148 417 176V292H166Z" fill="#111" />
          <g transform="translate(201 101) rotate(-18 60 180)">
            <use href="#bill" />
          </g>
          <g transform="translate(257 65) rotate(5 60 180)">
            <use href="#bill" />
          </g>
          <g transform="translate(298 93) rotate(26 60 180)">
            <use href="#bill" />
          </g>
          <path
            d="M165 222Q165 241 188 241H417Q441 241 441 265V380Q441 399 420 399H190Q165 399 165 373Z"
            fill="#111"
          />
          <path
            d="M165 217Q165 235 187 235H413Q433 235 433 256V371Q433 389 411 389H188Q165 389 165 365Z"
            fill="#ffcb21"
          />
          <path
            d="M179 249Q185 251 199 251H405Q418 251 418 265V358Q418 373 403 373H196Q180 373 180 357Z"
            strokeDasharray="6 7"
            strokeWidth="1.6"
          />
          <path d="M454 284H391A30 30 0 0 0 391 344H454Z" fill="#111" />
          <path d="M452 278H388A30 30 0 0 0 388 338H452Z" fill="white" />
          <circle cx="389" cy="308" r="11" fill="#111" />
          <path
            d="M211 324L232 282H253L233 324H263L254 341H221Q204 341 211 324Z"
            fill="#111"
            stroke="none"
          />
        </g>
      </g>
      <g className="coin">
        <use href="#coin" transform="translate(495 94) rotate(27)" />
      </g>
      <g className="coin second">
        <use href="#coin" transform="translate(98 355) rotate(-23) scale(.8)" />
      </g>
      <g strokeWidth="4">
        <path d="M452 56L443 44M462 48L459 30M530 141L541 152M55 354L38 359M57 338L45 335" />
      </g>
      <path
        d="M410 414L421 436L443 447L421 456L410 477L400 456L379 447L400 436Z"
        fill="#101013"
        stroke="none"
      />
    </svg>
  )
}

export function Mini({ kind }: { kind: number }) {
  return (
    <svg
      viewBox="0 0 212 155"
      aria-hidden="true"
      className="mini"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
      strokeLinecap="round"
      fill="none"
    >
      <path d="M31 14V44M16 29H46M21 19L41 39M21 39L41 19M175 116V144M161 130H189M165 120L185 140M165 140L185 120" />
      <path d="M178 10L182 20L192 24L182 28L178 38L174 28L164 24L174 20Z" fill="currentColor" />
      {kind === 0 ? (
        <>
          <path
            d="M23 94C-2 139 58 149 64 122C72 86 27 122 80 138Q110 143 140 102"
            strokeDasharray="5 5"
          />
          <path d="M35 66L175 21L132 126L92 97L71 115L70 81Z" fill="white" />
          <path d="M70 81L175 21L92 97L71 115Z" fill="#101013" />
          <path d="M71 115L83 89L175 21L92 97Z" fill="white" />
          <path d="M133 125L113 102L140 82Z" fill="#ffcb21" />
        </>
      ) : kind === 1 ? (
        <>
          {[0, 1, 2].map((i) => (
            <rect key={i} x={36 + i * 8} y={47 - i * 8} width="116" height="82" rx="6" fill="white" />
          ))}
          <path d="M52 49H168M65 65H109M65 79H91M65 94H99M60 40H62M69 40H71M78 40H80" />
          <circle cx="134" cy="91" r="25" fill="white" />
          <path d="M153 109L176 132" strokeWidth="9" />
          <path d="M121 92L131 102L149 81" strokeWidth="5" />
        </>
      ) : kind === 2 ? (
        <>
          <circle cx="105" cy="79" r="50" strokeDasharray="4 5" />
          <circle cx="105" cy="79" r="36" />
          <path d="M112 62C99 53 83 75 104 79C124 83 111 102 95 96M105 55V102" strokeWidth="4" />
          <path d="M41 95A65 65 0 1 1 150 129M24 78L41 99L55 75" strokeWidth="5" />
        </>
      ) : (
        <>
          <path d="M79 78V54A30 30 0 1 1 139 54V85" strokeWidth="10" />
          <rect x="57" y="64" width="104" height="69" rx="9" fill="#ffcb21" />
          <path d="M106 101A9 9 0 1 1 112 101L116 116H102Z" fill="currentColor" />
        </>
      )}
    </svg>
  )
}
