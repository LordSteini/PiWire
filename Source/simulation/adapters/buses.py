"""Small explicit smbus(2), spidev and pyserial-compatible functional adapters."""
import errno
import sys
import time
import types


def install(request):
    def call(protocol,**data):
        try:return request('bus',protocol=protocol,**data)
        except RuntimeError as error:raise OSError(errno.EREMOTEIO,str(error)) from error

    class Message:
        def __init__(self,address,data,read=False):self.addr=address;self.buf=bytearray(data);self.flags=int(read)
        @property
        def len(self):return len(self.buf)
        def __iter__(self):return iter(self.buf)
        def __len__(self):return len(self.buf)
        @staticmethod
        def write(address,data):return Message(address,data)
        @staticmethod
        def read(address,length):
            if type(length)!=int or not 0<=length<=2048:raise ValueError('I2C read length must be from 0 to 2048')
            return Message(address,bytes(length),True)

    class SMBus:
        def __init__(self,bus=None,force=False):self.bus=None;self._pec=False;self.open(bus) if bus is not None else None
        def open(self,bus):
            if type(bus)!=int or bus!=1:raise ValueError('Only simulated I2C bus 1 is supported')
            call('i2c',operation='init',bus=bus);self.bus=bus
        def close(self):self.bus=None
        def __enter__(self):return self
        def __exit__(self,*args):self.close()
        @property
        def pec(self):return self._pec
        @pec.setter
        def pec(self,value):
            if value:raise NotImplementedError('SMBus packet-error checking is not modeled')
            self._pec=False
        def io(self,address,write=(),read=0):
            if self.bus is None:raise OSError('I2C bus is closed')
            return call('i2c',bus=self.bus,address=address,write=list(write),read=read)
        def write_quick(self,address):self.io(address)
        def read_byte(self,address,force=None):return self.io(address,read=1)[0]
        def write_byte(self,address,value,force=None):self.io(address,[value])
        def read_byte_data(self,address,register,force=None):return self.io(address,[register],1)[0]
        def write_byte_data(self,address,register,value,force=None):self.io(address,[register,value])
        def read_word_data(self,address,register,force=None):
            values=self.io(address,[register],2);return values[0]|(values[1]<<8)
        def write_word_data(self,address,register,value,force=None):
            if type(value)!=int or not 0<=value<=65535:raise ValueError('Expected an unsigned 16-bit word')
            self.io(address,[register,value&255,(value>>8)&255])
        def read_i2c_block_data(self,address,register,length,force=None):
            if type(length)!=int or not 1<=length<=32:raise ValueError('SMBus I2C block reads require 1–32 bytes')
            return self.io(address,[register],length)
        def write_i2c_block_data(self,address,register,data,force=None):
            if not 1<=len(data)<=32:raise ValueError('SMBus I2C block writes require 1–32 bytes')
            self.io(address,[register,*data])
        def i2c_rdwr(self,*messages):
            if len(messages)>42:raise ValueError('At most 42 I2C messages are supported')
            for m in messages:
                if not isinstance(m,Message):raise TypeError('Expected i2c_msg')
                if m.flags:m.buf[:]=bytes(self.io(m.addr,read=len(m)))
                else:self.io(m.addr,list(m.buf))

    class SpiDev:
        def __init__(self,bus=None,device=None):
            self.opened=False;self.mode=0;self.max_speed_hz=500000;self.bits_per_word=8;self.lsbfirst=False;self.cshigh=False;self.no_cs=False
            if bus is not None:self.open(bus,0 if device is None else device)
        def open(self,bus,device):
            if type(bus)!=int or bus!=0 or type(device)!=int or device not in (0,1):raise ValueError('Only simulated SPI0 CE0/CE1 are supported')
            call('spi',operation='init',bus=bus,device=device,mode=self.mode);self.bus=bus;self.device=device;self.opened=True
        def close(self):self.opened=False
        @property
        def closed(self):return not self.opened
        @property
        def clock_mode(self):return self.mode
        @clock_mode.setter
        def clock_mode(self,value):self.mode=value
        @property
        def rate(self):return self.max_speed_hz
        @rate.setter
        def rate(self,value):self.max_speed_hz=value
        def xfer2(self,data,speed_hz=0,delay_usec=0,bits_per_word=0):
            if not self.opened:raise OSError('SPI is closed')
            if self.bits_per_word!=8 or bits_per_word not in (0,8) or self.lsbfirst or self.cshigh or self.no_cs:raise NotImplementedError('Only 8-bit MSB-first active-low chip-select frames are modeled')
            if delay_usec:raise NotImplementedError('Per-byte SPI delays are not modeled')
            return call('spi',bus=self.bus,device=self.device,mode=self.mode,speed=speed_hz or self.max_speed_hz,write=list(data))
        xfer=xfer2;transfer=xfer2
        def writebytes(self,data):self.xfer2(data)
        def readbytes(self,length):return self.xfer2([0]*length)

    class Serial:
        def __init__(self,port=None,baudrate=9600,bytesize=8,parity='N',stopbits=1,timeout=None,write_timeout=None,xonxoff=False,rtscts=False,dsrdtr=False,**kwargs):
            if kwargs or bytesize!=8 or parity!='N' or stopbits!=1 or xonxoff or rtscts or dsrdtr:raise NotImplementedError('Simulated UART supports 8N1 without flow control')
            if type(baudrate)!=int or not 1<=baudrate<=10000000:raise ValueError('Invalid baud rate')
            if timeout is not None and (not isinstance(timeout,(int,float)) or timeout<0):raise ValueError('Invalid serial timeout')
            self.port=port;self.baudrate=baudrate;self.timeout=timeout;self.is_open=False
            if port is not None:self.open()
        def open(self):
            if self.port not in ('/dev/serial0','/dev/ttyAMA0','/dev/ttyS0','piwire://uart0'):raise ValueError('Only the simulated Raspberry Pi UART0 is available')
            call('uart',operation='init',bus=0);self.is_open=True
        def close(self):self.is_open=False
        def __enter__(self):return self
        def __exit__(self,*args):self.close()
        def io(self,**kwargs):
            if not self.is_open:raise OSError('Serial port is closed')
            return call('uart',bus=0,**kwargs)
        @property
        def in_waiting(self):return self.io(operation='available')['available']
        def reset_input_buffer(self):self.io(operation='purge')
        def write(self,data):return self.io(write=list(bytes(data)))['written']
        def flush(self):pass
        def read(self,size=1):
            if type(size)!=int or not 0<=size<=2048:raise ValueError('Read size must be from 0 to 2048')
            output=bytearray();deadline=None if self.timeout is None else time.monotonic()+self.timeout
            while len(output)<size:
                output.extend(self.io(read=size-len(output))['data'])
                if len(output)==size or self.timeout==0 or deadline is not None and time.monotonic()>=deadline:break
                time.sleep(.005)
            return bytes(output)
        def read_until(self,expected=b'\n',size=None):
            output=bytearray()
            while size is None or len(output)<size:
                value=self.read(1)
                if not value:break
                output.extend(value)
                if output.endswith(expected):break
            return bytes(output)
        def readline(self,size=None):return self.read_until(size=size)
        def read_all(self):return self.read(min(2048,self.in_waiting))

    for name in ('smbus','smbus2'):
        module=types.ModuleType(name);module.SMBus=SMBus;module.i2c_msg=Message;sys.modules[name]=module
    module=types.ModuleType('spidev');module.SpiDev=SpiDev;sys.modules['spidev']=module
    module=types.ModuleType('serial');module.Serial=Serial;module.SerialException=OSError;module.SerialTimeoutException=TimeoutError;module.EIGHTBITS=8;module.PARITY_NONE='N';module.STOPBITS_ONE=1;sys.modules['serial']=module
