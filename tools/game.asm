; GAME.COM для дискеты GAMES на сайте FM: «Угадай число», чтобы примеры из
; FM.MNU было что запускать. Только БДОС, одинаково под T-72 и RDS.

BDOS    EQU  5

        ORG  100h
        LXI  D,hello
        CALL print
new:    LXI  D,ready
        CALL print
        MVI  B,1                ; число 1..99 - сколько кругов ждали клавишу
seed:   INR  B
        MOV  A,B
        CPI  100
        JC   seed1
        MVI  B,1
seed1:  PUSH B
        MVI  C,6
        MVI  E,0FFh
        CALL BDOS
        POP  B
        ORA  A
        JZ   seed
        MOV  A,B
        STA  secret
        MVI  A,'0'
        STA  tries
        STA  tries+1

ask:    LXI  D,prompt
        CALL print
        MVI  C,10
        LXI  D,buf
        CALL BDOS
        LXI  H,buf+1
        MOV  A,M
        ORA  A
        JZ   quit               ; пустая строка - выход
        MOV  C,A
        MVI  B,0                ; B - набранное число
num:    INX  H
        MOV  A,M
        SUI  '0'
        CPI  10
        JNC  bad
        MOV  E,A
        MOV  A,B                ; B = B*10 + цифра
        ADD  A
        ADD  A
        ADD  B
        ADD  A
        ADD  E
        MOV  B,A
        DCR  C
        JNZ  num
        LXI  H,tries+1          ; попытки - две цифры
        INR  M
        MOV  A,M
        CPI  '9'+1
        JC   cmpr
        MVI  M,'0'
        DCX  H
        INR  M
cmpr:   LDA  secret
        CMP  B
        JZ   win
        LXI  D,more
        JNC  say
        LXI  D,less
say:    CALL print
        JMP  ask
bad:    LXI  D,wrong
        JMP  say
win:    LXI  D,won
        CALL print
        JMP  new

quit:   LXI  D,bye
print:  MVI  C,9
        JMP  BDOS               ; у quit - возврат в систему

hello:  DB   13,10,'Угадай число от 1 до 99.',13,10
        DB   'Пустая строка (ВК) - выход в FM.',13,10,'$'
ready:  DB   13,10,'Нажмите любую клавишу, и я загадаю.',13,10,'$'
prompt: DB   13,10,'Ваше число: $'
more:   DB   13,10,'Мое больше.$'
less:   DB   13,10,'Мое меньше.$'
wrong:  DB   13,10,'Нужны одна или две цифры.$'
won:    DB   13,10,'Угадали! Попыток: '
tries:  DB   '00',13,10,'$'
bye:    DB   13,10,'До встречи.',13,10,'$'
secret: DB   0
buf:    DB   3,0,0,0,0,0
        END
